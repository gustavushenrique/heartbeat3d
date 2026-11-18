# Pendências de negócio

> O que depende de **decisão ou informação do dono**, não de código: produto, preço, regra
> comercial, texto, foto, política. O que é construir, configurar ou integrar está em
> [`tecnicas.md`](./tecnicas.md).
>
> Cada item tem número `PN-xxx`. As regras e os documentos que dependem dele citam o número
> (`[DEFINIR · PN-020]`), e na tela ele aparece como `[DEFINIR]`. **Ao decidir:** o item
> **sai deste arquivo**, a decisão vai, com data, para
> [`../negocio/decisoes.md`](../negocio/decisoes.md), e a regra, o código e os mocks mudam
> juntos. O arquivo lista só o que está em aberto. Número removido não é reaproveitado.
>
> **Status de cada item** (padrão do adois): `[ ]` aberto · **decidido por padrão,
> reversível**: o agente escolheu um comportamento para não travar, escreveu qual e por quê, e
> ele vale até o dono mudar. Continua aberto até o dono confirmar.
>
> Atualizado em 13/11/2026. Histórico anterior: [`../historico/pendencias-ate-13-11.md`](../historico/pendencias-ate-13-11.md).

## PN-00x · Valores e números

- [ ] **PN-001 · Parâmetros de custo**: tarifa de energia, consumo medido da A1, desgaste da
  máquina, valor da hora, minutos de mão de obra por peça, embalagem, perda %, taxas %,
  impostos %, margem %. Hoje são valores de exemplo na calculadora.
- [ ] **PN-002 · Capacidade de produção**: peças por dia (hoje 6) e prazo base em dias úteis
  ("[N] dias úteis" na home e nos produtos).
- [ ] **PN-003 · Preços reais** de todos os produtos e opções (hoje são de teste).
- [ ] **PN-004 · Acréscimos do montador**: formatos, acabamentos, PETG.
- [ ] **PN-005 · Embrulho de presente**: valor (hoje R$ 5,00 de teste).
- [ ] **PN-006 · Preço dos kits.** Cada kit tem preço próprio (RN-050), gravado no banco. O
  seed manteve o valor que o mock calculava (cerca de 15% abaixo da soma avulsa); falta o
  preço real de cada kit.

## PN-01x · Desenvolvimento dos produtos

O trabalho de produto, um por um, seguindo o [cronograma de produtos](../negocio/cronograma-produtos.md)
(3 por dia útil). Para cada produto, a ficha completa que o cadastro do admin vai pedir
(RN-033):

| Campo | Exemplo | Onde vai |
|---|---|---|
| Nome e tipo | "HTTP/1.1 200 OK" · Placa de porta | Título e rótulo do card |
| Descrição | Uma resposta HTTP que vira boas-vindas… | Página do produto |
| Categoria e profissões | Decoração › Porta · Developer | Menu e filtros |
| Opções | Tamanhos, ou Essencial · Padrão · Premium | Seletor de opção |
| Por opção: medidas da peça | 240 × 120 × 3 mm | Ficha técnica |
| Por opção: peso da peça e embalada | 85 g · 140 g | Frete |
| Por opção: medidas da embalagem | 260 × 140 × 30 mm | Frete |
| Por opção: gramas de filamento e minutos de impressão | 62 g · 95 min | Estoque e calculadora |
| Por opção: preço | R$ 99,90 | Loja |
| Material | PLA, PETG ou os dois, com acréscimo | Seletor de material |
| Cores | Paletas permitidas, ou "2 cores (base + detalhe)" | Seletor de paleta |
| Acabamento | Lisa, texturizada, fibra de carbono, diamante | Fixo no produto |
| Personalização | Rótulo, exemplo, limite de caracteres, obrigatória ou não | Campo de texto |
| Ficha técnica | Fixação, compatibilidade | Especificações |
| Fotos | Peça real, com texto alternativo | Galeria |
| Modelo 3D | Próprio, criar, MakerWorld, MakerWorld remix + licença | Só admin |

- [ ] **PN-010 · Fichas completas dos 42 produtos** com os campos acima. Proposta atual em
  [`../negocio/catalogo.md`](../negocio/catalogo.md); conferir e completar no teste de
  impressão de cada um.
- [ ] **PN-011 · Revisar as 3 opções** (Essencial · Padrão · Premium) de cada produto
  específico: o que muda, medidas e preço.
- [ ] **PN-012 · Revisão do texto personalizado** (RN-047): revisar antes de imprimir
  (palavrão, marca, personagem)? Pode recusar o pedido por isso?
- [ ] **PN-013 · Pedido com cores ou acabamentos diferentes** (RN-090): hoje entra no lote
  pelo primeiro item.
- [ ] **PN-014 · Origem e licença do modelo 3D** de cada produto, marcadas no cronograma
  e no `ORIGEM.md` da pasta do produto em [`modelos-3d/`](../../modelos-3d/README.md), antes
  de vender.
- [ ] **PN-015 · Medidas a confirmar no teste**: encaixe da keycap (padrão MX?), caixa de
  jogos de mídia física, webcams da tampa (opção Padrão), carga do suporte de headset,
  tamanho máximo do pacote no prendedor.
- [ ] **PN-016 · Fotos reais** de cada produto (hoje: prévia gerada e ilustração).
- [ ] **PN-017 · Calibração das cores**: hex de cada filamento a partir de foto da peça.
- [ ] **PN-018 · Texto personalizado sem molde**: em que linha da placa entra (hoje, a
  última).

## PN-02x · Catálogo e vitrine

- [ ] **PN-020 · Produto oculto** (RN-031): oculto continua vendendo pelo link direto, ou
  some de vez? **Decidido por padrão, reversível.** Proposta em vigor: oculto continua vendendo pelo link.
- [ ] **PN-021 · Troca de slug** depois de publicado (RN-034): proibir (atual) ou permitir
  com redirecionamento? **Decidido por padrão, reversível.** Proposta em vigor: slug trava após publicar.
- [ ] **PN-023 · Profissões**: lista definitiva e quais produtos entram em cada uma (hoje 4
  de exemplo, com 6 produtos).
- [ ] **PN-024 · Kits**: quais kits, peças e paletas (hoje 3 de exemplo).
- [ ] **PN-026 · Produto sem escolha de cor** (RN-033): a regra só exige paleta quando o
  cliente escolhe a cor, mas o cadastro não tem como marcar um produto sem escolha, e a loja
  sempre mostra uma paleta. Existe produto sem escolha de cor (acessório de uma cor só)? Se
  existir, como a loja mostra? **Decidido por padrão, reversível.** Proposta em vigor: toda
  publicação exige pelo menos uma paleta.
- [ ] **PN-025 · Dados de produção e de frete de cada opção**: peso da peça, medidas e peso da
  embalagem, gramas de filamento e minutos de impressão. No banco são opcionais até haver os
  valores reais (módulo 3); a publicação passa a exigi-los no cadastro (RN-033, módulo 5).
  **Decidir antes do módulo 6:** a cotação de frete depende de peso e medidas.

## PN-03x · Clientes

- [ ] **PN-030 · Troca de e-mail da conta** (RN-024): entra no lançamento ou depois?

## PN-04x · Cupons

- [ ] **PN-040 · Código digitado × cupom automático** (RN-066): vale o de maior desconto
  (proposta) ou o digitado sempre ganha? **Decidido por padrão, reversível.** Proposta em vigor: vale o de maior desconto.
- [ ] **PN-041 · Cupom + desconto do Pix**: acumulam?
- [ ] **PN-042 · Trava do cupom automático** (cupons.md): proibir automático para o pedido
  todo sem "só primeira compra"? **Decidido por padrão, reversível.** Proposta em vigor: trava ligada.
- [ ] **PN-043 · Cupons do lançamento**: primeira compra (valor ou percentual, mínimo),
  boas-vindas da newsletter (hoje `CHANGELOG10`, sem regra), outros.

## PN-05x · Pedido, presente e comunidade

- [ ] **PN-050 · Presente**: a caixa vai sem preço? A nota fiscal vai junto ou só por
  e-mail? Cartão impresso ou escrito à mão?
- [ ] **PN-051 · Prazo para corrigir o texto** antes de o pedido entrar na fila ("[N] horas"
  na confirmação).
- [ ] **PN-052 · Na fila agora**: pode mostrar a cidade de quem comprou (sem nome), ou só o
  tipo de peça?
- [ ] **PN-053 · Lista de espera**: o e-mail "saiu!" vai sozinho ao liberar o produto ou o
  dono dispara?
- [ ] **PN-054 · Pedidos para empresas**: pedido mínimo, prova antes de imprimir, nota para
  CNPJ, prazo de resposta.
- [ ] **PN-055 · Newsletter**: frequência dos e-mails.
- [ ] **PN-056 · Status do pedido**: com que status nasce em cada forma de pagamento, e onde
  "aguardando pagamento", "atrasado" e "cancelado" aparecem para o cliente.

## PN-06x · Pagamento e frete

- [ ] **PN-060 · Gateway de pagamento**, parcelamento no cartão e desconto do Pix.
- [ ] **PN-061 · Prazos de expiração** do Pix e do boleto.
- [ ] **PN-062 · Transportadora e regras de frete** (Correios direto ou agregador; frete
  grátis acima de quanto?).
- [ ] **PN-063 · Nota fiscal**: emissão (manual no portal, ou integração) no Simples
  Nacional.

## PN-07x · Obrigatoriedades (etapa combinada para depois)

- [ ] **PN-070 · LGPD**: política de privacidade, exportação e exclusão de dados, prazo de
  guarda dos pedidos.
- [ ] **PN-071 · Termos de uso**.
- [ ] **PN-072 · Trocas e devoluções**, inclusive de personalizados (hoje "[DEFINIR]" no
  checkout); direito de arrependimento.
- [ ] **PN-073 · Prazos e envio** (página institucional).
- [ ] **PN-074 · Contato**: canais e horário.
- [ ] **PN-075 · Dados da empresa no rodapé** (razão social, CNPJ, endereço), exigidos pelo
  Decreto do e-commerce.

## PN-08x · Marca e conteúdo

- [ ] **PN-081 · Página Quem faz**: seu texto (2 ou 3 frases), sua foto com a impressora,
  fotos e vídeo do processo.
- [ ] **PN-082 · Domínio:** registrar `hb3d.com.br` (no CPF por enquanto) e, se livre,
  `heartbeat3d.com.br` para redirecionar. Renovação automática ligada.
- [ ] **PN-083 · Pedido de registro da marca no INPI:** "HEARTBEAT 3D", nominativa, classes
  20, 35 e 40. Ficar fora da 16 e da 42, onde há "heartbeat" em vigor de terceiros. Pesquisar
  também "HB3D". Consulta com agente de propriedade industrial recomendada antes de pagar.
- [ ] **PN-084 · Instagram:** criar `@hb3d` (e `@heartbeat3d` para redirecionar).
- [ ] **PN-085 · Transferir o domínio do CPF para o CNPJ**, antes do lançamento: o domínio
  fica com a empresa, junto da marca e da nota fiscal.
- [ ] **PN-087 · Robôs de IA**: bloquear (impede cópia do catálogo para treinamento) ou
  liberar (pode trazer visitas por buscas com IA)? Opção do Cloudflare
  ([`../infra/cloudflare.md`](../infra/cloudflare.md) §7).
- [ ] **PN-086 · Frase de apoio da marca**, sempre ao lado do nome, dizendo o que a loja
  vende (ex.: "placas e presentes nerd feitos em 3D").
