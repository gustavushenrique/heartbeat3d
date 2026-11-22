package middleware

import (
	"context"
	"math"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/time/rate"

	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
)

// Um IP que ficou este tempo sem aparecer sai da memória. O balde dele já estaria cheio de
// novo, então esquecê-lo não muda o resultado.
const tempoParaEsquecerIP = 10 * time.Minute

type visitante struct {
	limitador *rate.Limiter
	vistoEm   time.Time
}

// LimitadorPorIP é o teto de requisições por IP (RN-154). Cada IP tem um balde: cabem
// `porMinuto` requisições de uma vez, e ele se repõe nesse ritmo. Quem esvazia o balde
// recebe 429 e volta a passar sozinho; os outros IPs não são afetados.
//
// A contagem fica na memória do processo. Com mais de uma instância da API cada uma conta o
// próprio teto, e resolver isso exige contador compartilhado (docs/pendencias/tecnicas.md,
// DT-01).
type LimitadorPorIP struct {
	mu         sync.Mutex
	visitantes map[string]*visitante
	ritmo      rate.Limit
	rajada     int
	agora      func() time.Time
}

// NewLimitadorPorIP cria o limitador e a limpeza periódica, que para quando o contexto é
// cancelado.
func NewLimitadorPorIP(ctx context.Context, porMinuto int) *LimitadorPorIP {
	l := &LimitadorPorIP{
		visitantes: make(map[string]*visitante),
		ritmo:      rate.Limit(float64(porMinuto) / 60),
		rajada:     porMinuto,
		agora:      time.Now,
	}
	go l.limparPeriodicamente(ctx)
	return l
}

// Middleware aplica o teto. O IP é o que o Gin resolve a partir dos proxies confiáveis: sem
// isso, atrás de um proxy todos os visitantes dividiriam o mesmo balde.
func (l *LimitadorPorIP) Middleware() gin.HandlerFunc {
	return l.MiddlewareExceto()
}

// MiddlewareExceto aplica o teto a todas as rotas menos as listadas. O aviso do gateway de
// pagamento chega em rajadas, sempre dos mesmos IPs, e é protegido pela assinatura, não pelo
// teto (RN-081, PT-067).
func (l *LimitadorPorIP) MiddlewareExceto(caminhos ...string) gin.HandlerFunc {
	livres := make(map[string]bool, len(caminhos))
	for _, c := range caminhos {
		livres[c] = true
	}
	return func(c *gin.Context) {
		if livres[c.Request.URL.Path] {
			c.Next()
			return
		}
		espera := l.reservar(c.ClientIP())
		if espera > 0 {
			c.Header("Retry-After", strconv.Itoa(int(math.Ceil(espera.Seconds()))))
			handler.Falha(c, http.StatusTooManyRequests, handler.CodigoLimiteDeRequisicoes,
				"Muitas requisições em pouco tempo. Aguarde alguns segundos e tente de novo")
			return
		}
		c.Next()
	}
}

// reservar gasta uma ficha do balde do IP. Devolve zero quando a requisição passa, ou quanto
// falta para a próxima ficha quando o balde está vazio.
func (l *LimitadorPorIP) reservar(ip string) time.Duration {
	agora := l.agora()

	l.mu.Lock()
	v, existe := l.visitantes[ip]
	if !existe {
		v = &visitante{limitador: rate.NewLimiter(l.ritmo, l.rajada)}
		l.visitantes[ip] = v
	}
	v.vistoEm = agora
	l.mu.Unlock()

	reserva := v.limitador.ReserveN(agora, 1)
	espera := reserva.DelayFrom(agora)
	if espera > 0 {
		// A requisição recusada não consome a ficha futura: sem devolver, quem insiste
		// empurraria a própria liberação para cada vez mais longe.
		reserva.CancelAt(agora)
	}
	return espera
}

func (l *LimitadorPorIP) limparPeriodicamente(ctx context.Context) {
	relogio := time.NewTicker(time.Minute)
	defer relogio.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-relogio.C:
			l.limpar()
		}
	}
}

func (l *LimitadorPorIP) limpar() {
	corte := l.agora().Add(-tempoParaEsquecerIP)
	l.mu.Lock()
	defer l.mu.Unlock()
	for ip, v := range l.visitantes {
		if v.vistoEm.Before(corte) {
			delete(l.visitantes, ip)
		}
	}
}
