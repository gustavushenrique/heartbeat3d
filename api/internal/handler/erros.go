package handler

import (
	"errors"
	"log/slog"
	"math"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Códigos de erro de infraestrutura (docs/api/conventions.md §3.3). Os de domínio entram
// junto com o módulo de cada um.
const (
	CodigoValidacao             = "ERR_VALIDACAO"
	CodigoRegistroNaoEncontrado = "ERR_REGISTRO_NAO_ENCONTRADO"
	CodigoRotaNaoEncontrada     = "ERR_ROTA_NAO_ENCONTRADA"
	CodigoLimiteDeRequisicoes   = "ERR_LIMITE_DE_REQUISICOES"
	CodigoCorpoGrandeDemais     = "ERR_CORPO_GRANDE_DEMAIS"
	CodigoServicoIndisponivel   = "ERR_SERVICO_INDISPONIVEL"
	CodigoInterno               = "ERR_INTERNO"
)

// Códigos do acesso (docs/api/conventions.md §3.1).
const (
	CodigoCredenciaisInvalidas = "ERR_CREDENCIAIS_INVALIDAS"
	CodigoContaSemSenha        = "ERR_CONTA_SEM_SENHA"
	CodigoEmailNaoVerificado   = "ERR_EMAIL_NAO_VERIFICADO"
	CodigoNaoAutenticado       = "ERR_NAO_AUTENTICADO"
	CodigoSessaoExpirada       = "ERR_SESSAO_EXPIRADA"
	CodigoSessaoRevogada       = "ERR_SESSAO_REVOGADA"
	CodigoSemPermissao         = "ERR_SEM_PERMISSAO"
	CodigoSenhaFraca           = "ERR_SENHA_FRACA"
	CodigoSenhaAtualIncorreta  = "ERR_SENHA_ATUAL_INCORRETA"
	CodigoCodigoInvalido       = "ERR_CODIGO_INVALIDO"
	CodigoCodigoExpirado       = "ERR_CODIGO_EXPIRADO"
	CodigoReenvioCedoDemais    = "ERR_REENVIO_CEDO_DEMAIS"
	CodigoVerificacaoHumana    = "ERR_VERIFICACAO_HUMANA"
)

// Códigos dos dados do cliente e da consulta de CEP.
const (
	CodigoDocumentoInvalido = "ERR_DOCUMENTO_INVALIDO"
	CodigoCPFEmUso          = "ERR_CPF_EM_USO"
	CodigoCEPNaoEncontrado  = "ERR_CEP_NAO_ENCONTRADO"
)

// Códigos do catálogo e do cadastro de personalização.
const (
	CodigoProdutoNaoEncontrado = "ERR_PRODUTO_NAO_ENCONTRADO"
	CodigoKitNaoEncontrado     = "ERR_KIT_NAO_ENCONTRADO"
	CodigoSlugEmUso            = "ERR_SLUG_EM_USO"
	CodigoEmUso                = "ERR_EM_USO"
	CodigoProdutoIncompleto    = "ERR_PRODUTO_INCOMPLETO"
)

// Códigos do carrinho e do frete (módulo 6).
const (
	CodigoItemIndisponivel     = "ERR_ITEM_INDISPONIVEL"
	CodigoPlacaInvalida        = "ERR_PLACA_INVALIDA"
	CodigoTextoInvalido        = "ERR_TEXTO_INVALIDO"
	CodigoCEPInvalido          = "ERR_CEP_INVALIDO"
	CodigoCotacaoNaoEncontrada = "ERR_COTACAO_NAO_ENCONTRADA"
	CodigoCotacaoExpirada      = "ERR_COTACAO_EXPIRADA"
)

// Códigos do pedido (módulo 7.1).
const (
	CodigoPedidoNaoEncontrado  = "ERR_PEDIDO_NAO_ENCONTRADO"
	CodigoPedidoDuplicado      = "ERR_PEDIDO_DUPLICADO"
	CodigoIdempotenciaConflito = "ERR_IDEMPOTENCIA_CONFLITO"
	CodigoTextoTravado         = "ERR_TEXTO_TRAVADO"
	// Pagamento (RN-080 a RN-089).
	CodigoPagamentoJaIniciado       = "ERR_PAGAMENTO_JA_INICIADO"
	CodigoPedidoNaoAguardaPagamento = "ERR_PEDIDO_NAO_AGUARDA_PAGAMENTO"
	CodigoParcelasInvalidas         = "ERR_PARCELAS_INVALIDAS"
	CodigoCartaoInvalido            = "ERR_CARTAO_INVALIDO"
	CodigoCancelamentoNaoPermitido  = "ERR_CANCELAMENTO_NAO_PERMITIDO"
	CodigoSemPagamentoAprovado      = "ERR_SEM_PAGAMENTO_APROVADO"
	CodigoEstornoAcimaDoPago        = "ERR_ESTORNO_ACIMA_DO_PAGO"
	CodigoAssinaturaInvalida        = "ERR_ASSINATURA_INVALIDA"
	// Admin de pedidos (módulo 9.1).
	CodigoTransicaoInvalida = "ERR_TRANSICAO_INVALIDA"
	// Envio (módulo 9.2).
	CodigoRemetenteIncompleto    = "ERR_REMETENTE_INCOMPLETO"
	CodigoSaldoInsuficiente      = "ERR_SALDO_INSUFICIENTE"
	CodigoEtiquetaEmGeracao      = "ERR_ETIQUETA_EM_GERACAO"
	CodigoItemNaoEncontrado      = "ERR_ITEM_NAO_ENCONTRADO"
	CodigoImpressaoFechada       = "ERR_IMPRESSAO_FECHADA"
	CodigoPecasPorImprimir       = "ERR_PECAS_POR_IMPRIMIR"
	CodigoEmbalagemNaoEncontrada = "ERR_EMBALAGEM_NAO_ENCONTRADA"
	CodigoNomeEmUso              = "ERR_NOME_EM_USO"
	CodigoCPFTravado             = "ERR_CPF_TRAVADO"
)

// Códigos do cupom (módulo 7.2).
const (
	CodigoCupomInvalido       = "ERR_CUPOM_INVALIDO"
	CodigoCupomExpirado       = "ERR_CUPOM_EXPIRADO"
	CodigoCupomValorMinimo    = "ERR_CUPOM_VALOR_MINIMO"
	CodigoCupomEsgotado       = "ERR_CUPOM_ESGOTADO"
	CodigoCupomLimiteCliente  = "ERR_CUPOM_LIMITE_CLIENTE"
	CodigoCupomPrimeiraCompra = "ERR_CUPOM_PRIMEIRA_COMPRA"
	CodigoCupomPedeCPF        = "ERR_CUPOM_PEDE_CPF"
	CodigoCupomSemItens       = "ERR_CUPOM_SEM_ITENS_ELEGIVEIS"
	CodigoCupomSuperado       = "ERR_CUPOM_SUPERADO"
	CodigoCupomNaoEncontrado  = "ERR_CUPOM_NAO_ENCONTRADO"
	CodigoCodigoDeCupomEmUso  = "ERR_CODIGO_CUPOM_EM_USO"
	CodigoCupomComUso         = "ERR_CUPOM_COM_USO"
	CodigoBannerNaoEncontrado = "ERR_BANNER_NAO_ENCONTRADO"
	CodigoLimiteDeBanners     = "ERR_LIMITE_DE_BANNERS"
	CodigoImagemNaoEncontrada = "ERR_IMAGEM_NAO_ENCONTRADA"
)

// motivosDoCupom ligam o motivo de o cupom não valer ao código e à frase da tela (RN-060 a
// RN-066). Inexistente e desativado são a mesma frase (RN-060).
var motivosDoCupom = []struct {
	erro     error
	codigo   string
	mensagem string
}{
	{domain.ErrCupomInvalido, CodigoCupomInvalido, "Cupom não encontrado. Confira o código"},
	{domain.ErrCupomExpirado, CodigoCupomExpirado, "Este cupom está fora da validade"},
	{domain.ErrCupomEsgotado, CodigoCupomEsgotado, "Este cupom já foi usado o máximo de vezes"},
	{domain.ErrCupomLimiteDoCliente, CodigoCupomLimiteCliente, "Você já usou este cupom o máximo de vezes"},
	{domain.ErrCupomPrimeiraCompra, CodigoCupomPrimeiraCompra, "Este cupom é só para a primeira compra"},
	{domain.ErrCupomPedeCPF, CodigoCupomPedeCPF, "Informe o CPF no checkout para usar este cupom"},
	{domain.ErrCupomSemItensElegiveis, CodigoCupomSemItens, "Nenhum item do carrinho vale para este cupom"},
	{domain.ErrCupomSuperado, CodigoCupomSuperado, "Outro desconto é maior e foi aplicado no lugar"},
}

// traducaoDoCupom devolve o código e a frase do motivo; o valor mínimo diz quanto falta (RN-062).
func traducaoDoCupom(err error) (codigo, mensagem string) {
	var minimo *domain.ErroCupomValorMinimo
	if errors.As(err, &minimo) {
		return CodigoCupomValorMinimo, "Faltam " + domain.Reais(minimo.FaltaCentavos) + " para usar este cupom"
	}
	for _, m := range motivosDoCupom {
		if errors.Is(err, m.erro) {
			return m.codigo, m.mensagem
		}
	}
	return "", ""
}

// Mensagens que mais de um ponto da borda usa.
const (
	MensagemErroInterno         = "Algo deu errado do nosso lado. Tente de novo em instantes"
	MensagemCorpoGrandeDemais   = "O conteúdo enviado é grande demais"
	mensagemServicoIndisponivel = "Serviço indisponível no momento. Tente de novo em instantes"
)

type traducao struct {
	erro     error
	status   int
	codigo   string
	mensagem string
	// campo, quando preenchido, repete a mensagem em data.campos, para o formulário destacar
	// o campo certo.
	campo string
}

// traducoes liga cada erro de domínio à resposta HTTP. Código novo entra aqui e na tabela
// de docs/api/conventions.md §3, no mesmo commit.
var traducoes = []traducao{
	{erro: domain.ErrRegistroNaoEncontrado, status: http.StatusNotFound, codigo: CodigoRegistroNaoEncontrado, mensagem: "Registro não encontrado"},
	{erro: domain.ErrServicoIndisponivel, status: http.StatusServiceUnavailable, codigo: CodigoServicoIndisponivel, mensagem: mensagemServicoIndisponivel},

	// RN-007: uma mensagem só, que não diz qual dos dois está errado.
	{erro: domain.ErrCredenciaisInvalidas, status: http.StatusUnauthorized, codigo: CodigoCredenciaisInvalidas, mensagem: "E-mail ou senha incorretos"},
	{erro: domain.ErrContaSemSenha, status: http.StatusConflict, codigo: CodigoContaSemSenha, mensagem: "Sua conta ainda não tem senha. Entre com um código enviado para o seu e-mail"},
	{erro: domain.ErrEmailNaoVerificado, status: http.StatusForbidden, codigo: CodigoEmailNaoVerificado, mensagem: "Falta confirmar o seu e-mail com o código que enviamos"},
	{erro: domain.ErrNaoAutenticado, status: http.StatusUnauthorized, codigo: CodigoNaoAutenticado, mensagem: "Entre na sua conta para continuar"},
	{erro: domain.ErrSessaoExpirada, status: http.StatusUnauthorized, codigo: CodigoSessaoExpirada, mensagem: "Sua sessão expirou. Entre de novo"},
	{erro: domain.ErrSessaoRevogada, status: http.StatusUnauthorized, codigo: CodigoSessaoRevogada, mensagem: "Sua sessão foi encerrada. Entre de novo"},
	{erro: domain.ErrSemPermissao, status: http.StatusForbidden, codigo: CodigoSemPermissao, mensagem: "Você não tem permissão para acessar esta área"},
	{erro: domain.ErrSenhaAtualIncorreta, status: http.StatusUnprocessableEntity, codigo: CodigoSenhaAtualIncorreta, mensagem: "A senha atual não confere", campo: "senha_atual"},
	{erro: domain.ErrCodigoInvalido, status: http.StatusUnprocessableEntity, codigo: CodigoCodigoInvalido, mensagem: "Código incorreto. Confira o e-mail e tente de novo", campo: "codigo"},
	{erro: domain.ErrCodigoExpirado, status: http.StatusUnprocessableEntity, codigo: CodigoCodigoExpirado, mensagem: "Este código não vale mais. Peça um novo", campo: "codigo"},
	{erro: domain.ErrDocumentoInvalido, status: http.StatusUnprocessableEntity, codigo: CodigoDocumentoInvalido, mensagem: "CPF inválido. Confira os números", campo: "cpf"},
	// RN-020: a mensagem manda ao suporte, onde o dono confere de quem é o CPF; a tela não
	// tem como resolver sozinha um CPF que está em outra conta.
	{erro: domain.ErrCPFEmUso, status: http.StatusConflict, codigo: CodigoCPFEmUso, mensagem: "Este CPF já está em outra conta. Fale com o suporte", campo: "cpf"},
	// RN-025: não impede salvar o endereço; a tela pede que a pessoa preencha à mão.
	{erro: domain.ErrCEPNaoEncontrado, status: http.StatusNotFound, codigo: CodigoCEPNaoEncontrado, mensagem: "Não achamos este CEP. Preencha o endereço à mão"},
	// RN-030 e RN-051: rascunho, inativo e kit com peça fora de venda respondem como inexistentes.
	{erro: domain.ErrProdutoNaoEncontrado, status: http.StatusNotFound, codigo: CodigoProdutoNaoEncontrado, mensagem: "Produto não encontrado"},
	{erro: domain.ErrKitNaoEncontrado, status: http.StatusNotFound, codigo: CodigoKitNaoEncontrado, mensagem: "Kit não encontrado"},
	// RN-048: o slug sai do nome, e é no nome que o admin corrige.
	{erro: domain.ErrSlugEmUso, status: http.StatusConflict, codigo: CodigoSlugEmUso, mensagem: "Já existe um item com esse nome", campo: "nome"},
	// RN-034: no produto, o slug é um campo do editor; no kit, sai do título.
	{erro: domain.ErrSlugDoProdutoEmUso, status: http.StatusConflict, codigo: CodigoSlugEmUso, mensagem: "Outro produto já usa este endereço", campo: "slug"},
	{erro: domain.ErrSlugDoKitEmUso, status: http.StatusConflict, codigo: CodigoSlugEmUso, mensagem: "Já existe um kit com esse título", campo: "titulo"},
	// RN-160: o CEP é o único dado da cotação que vem da pessoa, e é nele que ela corrige.
	{erro: domain.ErrCEPInvalido, status: http.StatusUnprocessableEntity, codigo: CodigoCEPInvalido, mensagem: "Não encontramos entrega para este CEP. Confira os números", campo: "cep"},
	{erro: domain.ErrNadaParaCotar, status: http.StatusUnprocessableEntity, codigo: CodigoItemIndisponivel, mensagem: "Nenhum item do carrinho está disponível para envio agora"},
	{erro: domain.ErrCotacaoNaoEncontrada, status: http.StatusNotFound, codigo: CodigoCotacaoNaoEncontrada, mensagem: "Cotação de frete não encontrada. Calcule o frete de novo"},
	// RN-072: a tela cota de novo, com os itens de agora.
	{erro: domain.ErrCotacaoExpirada, status: http.StatusUnprocessableEntity, codigo: CodigoCotacaoExpirada, mensagem: "A cotação de frete venceu. Calcule o frete de novo"},
	// RN-016 e RN-078: inexistente e alheio respondem igual.
	{erro: domain.ErrPedidoNaoEncontrado, status: http.StatusNotFound, codigo: CodigoPedidoNaoEncontrado, mensagem: "Pedido não encontrado"},
	// RN-079: a mesma chave com outro carrinho; a tela recomeça o checkout com chave nova.
	{erro: domain.ErrIdempotenciaConflito, status: http.StatusUnprocessableEntity, codigo: CodigoIdempotenciaConflito, mensagem: "O carrinho mudou desde o último envio. Confira e finalize de novo"},
	// RN-075: a peça já está sendo impressa.
	{erro: domain.ErrTextoTravado, status: http.StatusConflict, codigo: CodigoTextoTravado, mensagem: "A impressão já começou: o texto não pode mais ser corrigido. Fale com o suporte", campo: "texto"},
	// RN-077: a mudança não está na tabela, ou não é das que o admin faz à mão.
	{erro: domain.ErrTransicaoInvalida, status: http.StatusUnprocessableEntity, codigo: CodigoTransicaoInvalida, mensagem: "Essa mudança de status não é possível agora. Recarregue o pedido"},
	// RN-176: a etiqueta precisa do remetente completo; a tela leva à configuração.
	{erro: domain.ErrRemetenteIncompleto, status: http.StatusUnprocessableEntity, codigo: CodigoRemetenteIncompleto, mensagem: "Preencha o remetente na configuração da loja antes de gerar a etiqueta"},
	// RN-178: o pedido continua impresso; depois de incluir saldo, gerar de novo continua a compra.
	{erro: domain.ErrSaldoInsuficiente, status: http.StatusUnprocessableEntity, codigo: CodigoSaldoInsuficiente, mensagem: "Sem saldo no Melhor Envio. Inclua saldo no painel do Melhor Envio e gere a etiqueta de novo"},
	// RN-162: paga e pedida, falta só o código; gerar de novo termina sem comprar outra.
	{erro: domain.ErrEtiquetaEmGeracao, status: http.StatusConflict, codigo: CodigoEtiquetaEmGeracao, mensagem: "A etiqueta está paga, e o Melhor Envio ainda está gerando. Ela aparece aqui sozinha em alguns minutos"},
	{erro: domain.ErrItemNaoEncontrado, status: http.StatusNotFound, codigo: CodigoItemNaoEncontrado, mensagem: "Item não encontrado neste pedido"},
	// RN-179: antes da fila, depois da impressão ou com a etiqueta começada, o andamento não muda.
	{erro: domain.ErrImpressaoFechada, status: http.StatusConflict, codigo: CodigoImpressaoFechada, mensagem: "O andamento da impressão deste item não pode mais mudar. Recarregue o pedido"},
	// RN-179: o envio e a retirada esperam todos os itens impressos.
	{erro: domain.ErrPecasPorImprimir, status: http.StatusUnprocessableEntity, codigo: CodigoPecasPorImprimir, mensagem: "Ainda há peças por imprimir neste pedido. Marque todas como impressas antes"},
	{erro: domain.ErrEmbalagemNaoEncontrada, status: http.StatusNotFound, codigo: CodigoEmbalagemNaoEncontrada, mensagem: "Embalagem não encontrada"},
	// RN-177: o admin escolhe a caixa pelo nome.
	{erro: domain.ErrNomeDeEmbalagemEmUso, status: http.StatusConflict, codigo: CodigoNomeEmUso, mensagem: "Já existe uma embalagem com esse nome", campo: "nome"},
	// RN-082: o Pix já gerado volta igual; o cartão em análise espera a resposta do emissor.
	{erro: domain.ErrPagamentoJaIniciado, status: http.StatusConflict, codigo: CodigoPagamentoJaIniciado, mensagem: "O pagamento deste pedido já está em andamento. Aguarde a confirmação"},
	// RN-082: pago, cancelado ou com o prazo vencido.
	{erro: domain.ErrPedidoNaoAguardaPagamento, status: http.StatusConflict, codigo: CodigoPedidoNaoAguardaPagamento, mensagem: "Este pedido não está mais aguardando pagamento"},
	{erro: domain.ErrParcelasInvalidas, status: http.StatusUnprocessableEntity, codigo: CodigoParcelasInvalidas, mensagem: "Escolha de 1 a 5 parcelas", campo: "parcelas"},
	// RN-084: o formulário gera outro token na nova tentativa.
	{erro: domain.ErrCartaoInvalido, status: http.StatusUnprocessableEntity, codigo: CodigoCartaoInvalido, mensagem: "Não conseguimos usar os dados do cartão. Confira e tente de novo", campo: "token_cartao"},
	// RN-087: a impressão começou; o caminho é o suporte.
	{erro: domain.ErrCancelamentoNaoPermitido, status: http.StatusConflict, codigo: CodigoCancelamentoNaoPermitido, mensagem: "A impressão já começou, e o pedido não pode mais ser cancelado por aqui. Fale com o suporte"},
	{erro: domain.ErrSemPagamentoAprovado, status: http.StatusUnprocessableEntity, codigo: CodigoSemPagamentoAprovado, mensagem: "Este pedido não tem pagamento aprovado para devolver"},
	// RN-081: aviso que não veio do gateway.
	{erro: domain.ErrAssinaturaInvalida, status: http.StatusUnauthorized, codigo: CodigoAssinaturaInvalida, mensagem: "Assinatura inválida"},
	// RN-020: a troca do CPF depois do primeiro pedido pago é do suporte, que confere o documento.
	{erro: domain.ErrCPFTravado, status: http.StatusConflict, codigo: CodigoCPFTravado, mensagem: "O CPF não muda depois do primeiro pedido pago. Fale com o suporte", campo: "cpf"},
	{erro: domain.ErrCupomNaoEncontrado, status: http.StatusNotFound, codigo: CodigoCupomNaoEncontrado, mensagem: "Cupom não encontrado"},
	// RN-060: o código é único, sem diferenciar maiúscula.
	{erro: domain.ErrCodigoDeCupomEmUso, status: http.StatusConflict, codigo: CodigoCodigoDeCupomEmUso, mensagem: "Outro cupom já usa este código", campo: "codigo"},
	// RN-069: o histórico do cupom usado não muda.
	{erro: domain.ErrCupomComUso, status: http.StatusConflict, codigo: CodigoCupomComUso, mensagem: "Este cupom já foi usado: código, tipo e valor não mudam, e ele não pode ser excluído. Desative ou encerre a validade"},
	{erro: domain.ErrBannerNaoEncontrado, status: http.StatusNotFound, codigo: CodigoBannerNaoEncontrado, mensagem: "Banner não encontrado"},
	// RN-172: a rota pública responde igual para imagem inexistente e de banner fora do ar.
	{erro: domain.ErrImagemNaoEncontrada, status: http.StatusNotFound, codigo: CodigoImagemNaoEncontrada, mensagem: "Imagem não encontrada"},
	// RN-170: no máximo 6 banners ativos ao mesmo tempo.
	{erro: domain.ErrLimiteDeBanners, status: http.StatusConflict, codigo: CodigoLimiteDeBanners, mensagem: "Já há 6 banners ativos. Desative um antes de ativar outro"},
	{erro: domain.ErrVerificacaoHumana, status: http.StatusUnprocessableEntity, codigo: CodigoVerificacaoHumana, mensagem: "Não conseguimos confirmar que você é uma pessoa. Tente de novo"},
}

// Erro traduz um erro vindo do serviço para a resposta HTTP. O que não tem tradução vira 500
// e é logado com a rota: o texto do erro é técnico e nunca chega ao cliente.
func Erro(c *gin.Context, err error) {
	ErroDeSenha(c, err, "senha")
}

// ErroDeSenha é o Erro para a rota cujo campo de senha tem outro nome: a troca de senha
// recebe "nova_senha", e é nele que a lista do que falta precisa aparecer (RN-002).
func ErroDeSenha(c *gin.Context, err error, campoDaSenha string) {
	var senhaFraca *domain.ErroSenhaFraca
	if errors.As(err, &senhaFraca) {
		falhaComDados(c, http.StatusUnprocessableEntity, CodigoSenhaFraca, "A senha não atende aos requisitos",
			gin.H{"campos": map[string]string{campoDaSenha: senhaFraca.Mensagem()}})
		return
	}
	var deValidacao *domain.ErroDeValidacao
	if errors.As(err, &deValidacao) {
		falhaComDados(c, http.StatusUnprocessableEntity, CodigoValidacao, mensagemDadosInvalidos, gin.H{"campos": deValidacao.Campos})
		return
	}
	var incompleto *domain.ErroProdutoIncompleto
	if errors.As(err, &incompleto) {
		// RN-033: o que falta vem por campo, no mesmo formato da validação, para o editor marcar
		// cada um e montar a lista do topo.
		falhaComDados(c, http.StatusUnprocessableEntity, CodigoProdutoIncompleto, "Faltam dados para o produto estar na loja", gin.H{"campos": incompleto.Campos})
		return
	}
	// O cupom que recusa o pedido (RN-060 a RN-066): o campo do cupom mostra o motivo.
	if codigo, mensagem := traducaoDoCupom(err); codigo != "" {
		falhaComDados(c, http.StatusUnprocessableEntity, codigo, mensagem, gin.H{"campos": map[string]string{"cupom": mensagem}})
		return
	}
	var acima *domain.ErroEstornoAcimaDoPago
	if errors.As(err, &acima) {
		// RN-083: a mensagem diz quanto ainda cabe devolver.
		mensagem := "Não há mais nada para devolver neste pedido"
		if acima.CabeCentavos > 0 {
			mensagem = "O estorno passa do que foi pago. Ainda cabe devolver " + domain.Reais(acima.CabeCentavos)
		}
		falhaComDados(c, http.StatusUnprocessableEntity, CodigoEstornoAcimaDoPago, mensagem,
			gin.H{"campos": map[string]string{"valor_centavos": mensagem}})
		return
	}
	var duplicado *domain.ErroPedidoDuplicado
	if errors.As(err, &duplicado) {
		// RN-079: o pedido já existe; a resposta leva o id para a tela abrir o pedido feito.
		falhaComDados(c, http.StatusConflict, CodigoPedidoDuplicado, "Este pedido já foi feito", gin.H{"pedido_id": duplicado.PedidoID.String()})
		return
	}
	var recusados *domain.ErroItensRecusados
	if errors.As(err, &recusados) {
		// RN-071: o código é o do primeiro item recusado; os campos apontam cada um.
		codigo := CodigoItemIndisponivel
		for _, motivo := range codigosDoProblema {
			if errors.Is(recusados.Erro, motivo.erro) {
				codigo = motivo.codigo
				break
			}
		}
		falhaComDados(c, http.StatusUnprocessableEntity, codigo, "Há itens do carrinho que não podem ser vendidos", gin.H{"campos": recusados.Campos})
		return
	}
	var emUso *domain.ErroEmUso
	if errors.As(err, &emUso) {
		// RN-041: a mensagem diz onde o item está em uso e o que fazer no lugar de excluir.
		Falha(c, http.StatusConflict, CodigoEmUso, emUso.Mensagem)
		return
	}
	var cedoDemais *domain.ErroReenvioCedoDemais
	if errors.As(err, &cedoDemais) {
		// RN-005: o Retry-After diz quanto falta dos 60 segundos.
		segundos := int(math.Ceil(cedoDemais.Espera.Seconds()))
		c.Header("Retry-After", strconv.Itoa(max(segundos, 1)))
		Falha(c, http.StatusTooManyRequests, CodigoReenvioCedoDemais, "Aguarde um pouco antes de pedir outro código")
		return
	}

	for _, t := range traducoes {
		if errors.Is(err, t.erro) {
			if t.status >= http.StatusInternalServerError {
				slog.ErrorContext(c.Request.Context(), "dependência indisponível", "rota", c.FullPath(), "erro", err)
			}
			if t.campo != "" {
				falhaComDados(c, t.status, t.codigo, t.mensagem, gin.H{"campos": map[string]string{t.campo: t.mensagem}})
				return
			}
			Falha(c, t.status, t.codigo, t.mensagem)
			return
		}
	}
	slog.ErrorContext(c.Request.Context(), "erro sem tradução", "rota", c.FullPath(), "erro", err)
	Falha(c, http.StatusInternalServerError, CodigoInterno, MensagemErroInterno)
}

// RotaNaoEncontrada responde o caminho ou o método que a API não tem.
func RotaNaoEncontrada(c *gin.Context) {
	Falha(c, http.StatusNotFound, CodigoRotaNaoEncontrada, "Rota não encontrada")
}
