package main

import (
	"context"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/config"
	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
	"github.com/gustavushenrique/heartbeat3d/api/internal/middleware"
)

// Cabeçalhos de onde sai o IP do visitante, em ordem. Na produção a requisição chega pelo
// túnel do Cloudflare, que informa o IP real no CF-Connecting-IP. O Gin só lê esses
// cabeçalhos quando a conexão vem de uma rede de TRUSTED_PROXIES; de qualquer outro lugar,
// vale o IP da conexão, e o cabeçalho forjado é ignorado.
var cabecalhosDeIP = []string{"CF-Connecting-IP", "X-Forwarded-For"}

// caminhoDoAvisoDePagamento é onde o Mercado Pago entrega os avisos (RN-081). É o mesmo endereço
// configurado no painel de Webhooks.
const caminhoDoAvisoDePagamento = "/api/v1/webhooks/pagamentos"

// dependencias é o que as rotas precisam para existir. Cresce a cada módulo.
type dependencias struct {
	saude        *handler.SaudeHandler
	acesso       *handler.AcessoHandler
	clientes     *handler.ClientesHandler
	cep          *handler.CEPHandler
	catalogo     *handler.CatalogoHandler
	personaliza  *handler.PersonalizacaoHandler
	produtos     *handler.ProdutosHandler
	carrinho     *handler.CarrinhoHandler
	pedidos      *handler.PedidosHandler
	pagamentos   *handler.PagamentosHandler
	pedidosAdmin *handler.PedidosDoAdminHandler
	envio        *handler.EnvioHandler
	producao     *handler.ProducaoHandler
	cupons       *handler.CuponsHandler
	banners      *handler.BannersHandler
	autenticador middleware.Autenticador
	cookies      handler.Cookies
}

// novoRoteador monta os middlewares e registra as rotas. Toda rota registrada aqui precisa
// estar em openapi.yaml: um teste confere.
func novoRoteador(ctx context.Context, cfg config.Config, deps dependencias) (*gin.Engine, error) {
	if cfg.EmProducao() {
		gin.SetMode(gin.ReleaseMode)
	}
	handler.ConfigurarValidacao()

	roteador := gin.New()
	roteador.RemoteIPHeaders = cabecalhosDeIP
	if err := roteador.SetTrustedProxies(cfg.TrustedProxies); err != nil {
		return nil, err
	}
	roteador.NoRoute(handler.RotaNaoEncontrada)

	// A ordem importa. O log fica por fora da recuperação para registrar o 500 de um pânico,
	// e os limites vêm antes de qualquer trabalho.
	roteador.Use(
		middleware.RequestID(),
		middleware.Log(),
		middleware.Recuperacao(),
		middleware.CORS(cfg.AppURL),
		middleware.NewLimitadorPorIP(ctx, cfg.LimitePorMinuto).MiddlewareExceto(caminhoDoAvisoDePagamento),
		// RN-172: a imagem de banner é a única rota com arquivo até agora, com limite próprio.
		middleware.LimiteDeCorpo(middleware.LimiteCorpoJSON, map[string]int64{
			"/api/v1/admin/banners/imagens": middleware.LimiteCorpoImagemDeBanner,
		}),
	)

	// Infraestrutura, fora de /api/v1.
	roteador.GET("/health", deps.saude.Health)
	roteador.GET("/ready", deps.saude.Ready)

	v1 := roteador.Group("/api/v1")
	autenticado := middleware.Autenticado(deps.autenticador, deps.cookies)

	// RN-154: as rotas de autenticação têm um teto próprio, mais baixo que o global.
	auth := v1.Group("/auth", middleware.NewLimitadorPorIP(ctx, cfg.LimiteAuthPorMinuto).Middleware())
	auth.POST("/cadastro", deps.acesso.Cadastrar)
	auth.POST("/cadastro/verificar", deps.acesso.VerificarCadastro)
	auth.POST("/cadastro/reenviar-codigo", deps.acesso.ReenviarCodigoDeCadastro)
	auth.POST("/login", deps.acesso.Entrar)
	auth.POST("/codigo", deps.acesso.PedirCodigo)
	auth.POST("/codigo/verificar", deps.acesso.EntrarComCodigo)
	auth.POST("/refresh", deps.acesso.Renovar)
	auth.POST("/logout", deps.acesso.Sair)

	// RN-016: tudo em /sessao é do próprio usuário autenticado.
	daSessao := v1.Group("/sessao", autenticado)
	daSessao.PUT("/senha", deps.acesso.TrocarSenha)
	daSessao.GET("", deps.clientes.Obter)
	daSessao.PUT("", deps.clientes.Atualizar)
	daSessao.GET("/pedidos", deps.pedidos.Listar)

	// RN-025: consulta pública, com teto próprio porque cada uma pode sair para um serviço
	// externo.
	v1.GET("/ceps/:cep", middleware.NewLimitadorPorIP(ctx, cfg.LimiteCEPPorMinuto).Middleware(), deps.cep.Buscar)

	// Vitrine pública, igual para todo visitante: o navegador guarda, mas confere com o ETag a
	// cada leitura, e o que o admin salva aparece na hora (304 quando nada mudou).
	vitrine := v1.Group("", middleware.CachePublico())
	vitrine.GET("/categorias", deps.catalogo.Categorias)
	vitrine.GET("/produtos", deps.catalogo.Produtos)
	vitrine.GET("/produtos/:slug", deps.catalogo.Produto)
	vitrine.GET("/paletas", deps.catalogo.Paletas)
	vitrine.GET("/cores", deps.catalogo.Cores)
	vitrine.GET("/profissoes", deps.catalogo.Profissoes)
	vitrine.GET("/montador", deps.catalogo.Montador)
	vitrine.GET("/kits", deps.catalogo.Kits)
	vitrine.GET("/kits/:slug", deps.catalogo.Kit)
	// RN-170: o carrossel da home, já resolvido; o ETag faz a edição do admin aparecer na hora.
	vitrine.GET("/banners", deps.banners.NoAr)
	// RN-172: a imagem de fundo, só de banner no ar. Fora da vitrine porque o cache é outro: o id
	// muda a cada envio, e o conteúdo de um id fica em cache por um ano.
	v1.GET("/banners/imagens/:id", deps.banners.ImagemNoAr)
	// RN-092: a fila pública, sem dado pessoal. Fora da vitrine porque o cache é outro: a fila muda
	// sozinha, e o servidor e o navegador a guardam por um minuto.
	v1.GET("/fila", deps.producao.Fila)

	// Carrinho e frete (módulo 6): públicos, porque visitante também compra. O cálculo tem teto
	// próprio porque o front o chama a cada mudança do carrinho; a cotação, um mais baixo,
	// porque cada uma sai para o Melhor Envio (RN-154).
	// Sessão opcional: logado, o cupom de primeira compra é conferido pela conta (RN-064).
	v1.POST("/carrinho/calcular", middleware.NewLimitadorPorIP(ctx, cfg.LimiteCarrinhoPorMinuto).Middleware(),
		middleware.AutenticacaoOpcional(deps.autenticador, deps.cookies), deps.carrinho.Calcular)
	v1.POST("/frete/cotacao", middleware.NewLimitadorPorIP(ctx, cfg.LimiteFretePorMinuto).Middleware(), deps.carrinho.Cotar)
	v1.GET("/frete/cotacao/:id", deps.carrinho.Cotacao)

	// Pedido (módulo 7.1): visitante compra e acompanha pelo link do e-mail (RN-073, RN-078); com
	// sessão, ela é conferida, e o pedido vai para a conta dela.
	pedidos := v1.Group("/pedidos", middleware.AutenticacaoOpcional(deps.autenticador, deps.cookies))
	pedidos.POST("", middleware.NewLimitadorPorIP(ctx, cfg.LimiteCarrinhoPorMinuto).Middleware(), deps.pedidos.Criar)
	pedidos.GET("/:id", deps.pedidos.Obter)
	pedidos.PUT("/:id/itens/:item_id/texto", deps.pedidos.CorrigirTexto)
	// RN-080 a RN-087: cobrar, acompanhar e cancelar, pelo dono logado ou pelo link do e-mail.
	pedidos.POST("/:id/pagamento", middleware.NewLimitadorPorIP(ctx, cfg.LimiteCarrinhoPorMinuto).Middleware(), deps.pagamentos.Cobrar)
	pedidos.GET("/:id/pagamento", deps.pagamentos.Situacao)
	pedidos.POST("/:id/cancelamento", deps.pagamentos.Cancelar)

	// RN-081: o aviso do gateway, protegido pela assinatura e fora do teto por IP.
	roteador.POST(caminhoDoAvisoDePagamento, deps.pagamentos.Aviso)

	// RN-014: o papel é exigido aqui, no registro do grupo.
	admin := v1.Group("/admin", autenticado, middleware.ExigeAdmin())
	admin.GET("/sessao", deps.acesso.SessaoDoAdmin)

	// Cadastro de personalização (módulo 4): cores, formatos, acabamentos, paletas e montador.
	admin.GET("/cores", deps.personaliza.Cores)
	admin.POST("/cores", deps.personaliza.CriarCor)
	admin.PUT("/cores/:id", deps.personaliza.AtualizarCor)
	admin.DELETE("/cores/:id", deps.personaliza.ExcluirCor)
	admin.GET("/formatos", deps.personaliza.Formatos)
	admin.POST("/formatos", deps.personaliza.CriarFormato)
	admin.PUT("/formatos/:id", deps.personaliza.AtualizarFormato)
	admin.DELETE("/formatos/:id", deps.personaliza.ExcluirFormato)
	admin.GET("/acabamentos", deps.personaliza.Acabamentos)
	admin.POST("/acabamentos", deps.personaliza.CriarAcabamento)
	admin.PUT("/acabamentos/:id", deps.personaliza.AtualizarAcabamento)
	admin.DELETE("/acabamentos/:id", deps.personaliza.ExcluirAcabamento)
	admin.GET("/paletas", deps.personaliza.Paletas)
	admin.POST("/paletas", deps.personaliza.CriarPaleta)
	admin.PUT("/paletas/:id", deps.personaliza.AtualizarPaleta)
	admin.DELETE("/paletas/:id", deps.personaliza.ExcluirPaleta)
	admin.GET("/montador", deps.personaliza.Montador)
	admin.PUT("/montador", deps.personaliza.SalvarMontador)

	// Cadastro de produtos, kits e profissões (módulo 5). Publicar e inativar são rotas próprias,
	// e não um campo do PUT: têm pré-condição (RN-033) e ficam na trilha como mudança de status.
	admin.GET("/produtos", deps.produtos.Produtos)
	admin.POST("/produtos", deps.produtos.CriarProduto)
	admin.GET("/produtos/:id", deps.produtos.Produto)
	admin.PUT("/produtos/:id", deps.produtos.AtualizarProduto)
	admin.DELETE("/produtos/:id", deps.produtos.ExcluirProduto)
	admin.POST("/produtos/:id/publicar", deps.produtos.Publicar)
	admin.POST("/produtos/:id/inativar", deps.produtos.Inativar)
	admin.PATCH("/produtos/:id/vitrine", deps.produtos.AtualizarVitrine)
	admin.POST("/produtos/:id/duplicar", deps.produtos.Duplicar)
	admin.GET("/kits", deps.produtos.Kits)
	admin.POST("/kits", deps.produtos.CriarKit)
	admin.GET("/kits/:id", deps.produtos.Kit)
	admin.PUT("/kits/:id", deps.produtos.AtualizarKit)
	admin.DELETE("/kits/:id", deps.produtos.ExcluirKit)
	// Cadastro de cupons (módulo 7.2). Desativar é rota própria: é o caminho do cupom já usado
	// (RN-069), que não se exclui.
	// Módulo 9.1: a lista, o detalhe, o status e a previsão de envio (RN-077), e os contadores do menu.
	admin.GET("/pedidos", deps.pedidosAdmin.Listar)
	admin.GET("/pedidos/:id", deps.pedidosAdmin.Obter)
	admin.PATCH("/pedidos/:id/status", deps.pedidosAdmin.MudarStatus)
	admin.PUT("/pedidos/:id/previsao", deps.pedidosAdmin.DefinirPrevisao)
	admin.GET("/contadores", deps.pedidosAdmin.Contadores)
	// Módulo 9.2: a etiqueta do pedido, a configuração da loja e as embalagens.
	admin.GET("/pedidos/:id/etiqueta", deps.envio.Etiqueta)
	admin.POST("/pedidos/:id/etiqueta", deps.envio.GerarEtiqueta)
	admin.GET("/pedidos/:id/etiqueta/impressao", deps.envio.ImpressaoDaEtiqueta)
	admin.GET("/configuracao", deps.envio.Configuracao)
	admin.PUT("/configuracao", deps.envio.SalvarConfiguracao)
	admin.GET("/embalagens", deps.envio.Embalagens)
	admin.POST("/embalagens", deps.envio.CriarEmbalagem)
	admin.PUT("/embalagens/:id", deps.envio.AtualizarEmbalagem)
	admin.DELETE("/embalagens/:id", deps.envio.ExcluirEmbalagem)
	// Módulo 9.3: os lotes de impressão (RN-090), o andamento por item (RN-179) e a capacidade e o
	// prazo base da fila (RN-091).
	admin.GET("/producao/lotes", deps.producao.Lotes)
	admin.PUT("/pedidos/:id/itens/:item_id/impressao", deps.producao.MarcarImpresso)
	admin.DELETE("/pedidos/:id/itens/:item_id/impressao", deps.producao.DesmarcarImpresso)
	admin.GET("/configuracao/producao", deps.producao.Configuracao)
	admin.PUT("/configuracao/producao", deps.producao.SalvarConfiguracao)
	// RN-083: o estorno do pedido.
	admin.GET("/pedidos/:id/pagamentos", deps.pagamentos.Resumo)
	admin.POST("/pedidos/:id/estornos", deps.pagamentos.Estornar)
	admin.POST("/pedidos/:id/estornos/manual", deps.pagamentos.EstornoManual)

	admin.GET("/cupons", deps.cupons.Listar)
	admin.POST("/cupons", deps.cupons.Criar)
	admin.GET("/cupons/:id", deps.cupons.Obter)
	admin.PUT("/cupons/:id", deps.cupons.Atualizar)
	admin.DELETE("/cupons/:id", deps.cupons.Excluir)
	admin.POST("/cupons/:id/desativar", deps.cupons.Desativar)
	admin.GET("/cupons/:id/usos", deps.cupons.Usos)
	// Banners da home (entrega 7.3). A ordem é rota própria: grava a posição de todos de uma vez.
	admin.GET("/banners", deps.banners.Listar)
	admin.POST("/banners", deps.banners.Criar)
	admin.PUT("/banners/ordem", deps.banners.Ordenar)
	admin.GET("/banners/:id", deps.banners.Obter)
	admin.PUT("/banners/:id", deps.banners.Atualizar)
	admin.DELETE("/banners/:id", deps.banners.Excluir)
	// RN-172: o upload devolve o id, e o banner usa ao ser salvo; a leitura é a prévia do editor.
	admin.POST("/banners/imagens", deps.banners.EnviarImagem)
	admin.GET("/banners/imagens/:id", deps.banners.ImagemDoAdmin)
	admin.GET("/profissoes", deps.produtos.Profissoes)
	admin.POST("/profissoes", deps.produtos.CriarProfissao)
	admin.PUT("/profissoes/:id", deps.produtos.AtualizarProfissao)
	admin.DELETE("/profissoes/:id", deps.produtos.ExcluirProfissao)

	return roteador, nil
}
