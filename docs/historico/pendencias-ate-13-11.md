# Pendências

> Lista única do que falta **decidir** ou **informar**. No código, cada ponto aparece como `TODO(decisão)`. Atualizado em 13/11/2026 (personalidade da loja).
> Quando resolver um item, risque aqui e avise: o código e os mocks são ajustados juntos.

## 1. Guardado para depois (pedido do dono)

- [ ] **Revisar as 3 opções** (Essencial · Padrão · Premium) de cada produto específico: o que muda em cada uma, medidas e preço. Proposta atual em [04-catalogo.md](04-catalogo.md).
- [ ] **Valores reais**:
  - preços de todos os produtos e opções (hoje são valores de teste);
  - gramas e horas por peça (vêm do teste de impressão do [cronograma](05-cronograma.md)); hoje o financeiro usa estimativas fictícias por tipo;
  - parâmetros da calculadora: tarifa de energia, consumo medido da A1, desgaste da máquina, valor da hora, minutos por peça, embalagem, perda %, taxas %, impostos %, margem %;
  - frete (valores e prazos; integração com transportadora);
  - prazo de produção ("[N] dias úteis" na home e nos produtos);
  - desconto do Pix e parcelamento no cartão;
  - acréscimos do montador (formatos, acabamentos, PETG);
  - preço do embrulho de presente (hoje R$ 5,00 de teste);
  - desconto dos kits (hoje 15%) e cupom da newsletter (hoje `CHANGELOG10`, sem regra);
  - capacidade de peças por dia (hoje 6), que calcula o "prazo atual" da fila.

## 2. Perguntas em aberto

- [x] ~~**Montador:** o cliente pode digitar uma frase própria?~~ Sim, curta (13/11): até 2 linhas de 20 caracteres (menos se o formato pedir), sem emoji.
- [ ] **Frase própria:** revisar o texto antes de imprimir (palavrão, nome de marca/personagem)? Hoje o texto aparece na coluna "Texto" do admin para conferência manual.
- [ ] **Origem do modelo 3D** de cada produto (`PRÓPRIO`, `CRIAR`, `MW`, `MW-REMIX`) e licença dos modelos do MakerWorld. Marcar no [cronograma](05-cronograma.md).
- [ ] **Profissões:** lista definitiva de profissões e quais produtos entram em cada uma (hoje: Desenvolvedor(a), DevOps, Analista de dados, Gerente de operações, com 6 produtos de exemplo).
- [ ] **Paletas pelo admin:** criar combinações novas (ex.: Vermelho + Branco) ou manter as 4 fixas?
- [ ] **Política de trocas** de personalizados (aparece como "[DEFINIR]" no checkout).
- [ ] **Prazo para corrigir o texto** antes de o pedido entrar na fila ("[N] horas" na confirmação).
- [ ] **Status do pedido:** com que status o pedido nasce em cada forma de pagamento; onde "aguardando pagamento", "atrasado" e "cancelado" aparecem na linha do tempo do cliente.
- [ ] **Texto personalizado sem template:** em qual linha da placa ele entra (hoje: a última).
- [ ] **Próximo lote:** pedido com itens de cores ou acabamentos diferentes (hoje entra no lote pelo 1º item).
- [ ] **Medidas a confirmar no teste:** encaixe da keycap (padrão MX?), caixa de jogos de mídia física, webcams da tampa (opção Padrão), carga do suporte de headset, tamanho máximo do pacote no prendedor.

- [ ] **Presente:** a caixa vai sem preço? A nota fiscal vai junto ou só por e-mail? Como é o cartão (impresso, escrito à mão)?
- [ ] **Na fila agora:** ok mostrar tipo de peça, cores e cidade de quem comprou? (sem nome). Ou só tipo de peça?
- [ ] **Quem faz:** seu texto (2 ou 3 frases), sua foto com a impressora e as fotos do processo (aparecem como "[DEFINIR]" e "[FOTO]").
- [ ] **Pedidos para empresas:** pedido mínimo, prova antes de imprimir, nota para CNPJ, prazo de resposta (aparecem como "[DEFINIR]").
- [ ] **Newsletter:** frequência dos e-mails e ferramenta de envio.
- [ ] **Lista de espera:** o e-mail "saiu!" vai sozinho ao publicar o produto ou o dono dispara pelo admin?
- [ ] **Kits:** quais kits, peças e paletas (hoje 3 de exemplo).

## 3. Ainda não existe (telas e integrações)

- [ ] Fotos reais dos produtos (hoje: prévia gerada e ilustrações).
- [ ] Telas institucionais e obrigatórias: prazos e envio, trocas e personalizados, contato, privacidade (LGPD), termos (combinado: fica para a etapa de obrigatoriedades).
- [ ] Tela própria de acompanhamento do pedido (rastreio).
- [ ] Admin: **Fila de impressão** e **Produtos** (marcados "em breve").
- [ ] E-mails reais: código de acesso, confirmação de pedido, aviso de resposta no suporte.
- [ ] Trocar o e-mail da conta do cliente.
- [ ] Login do admin (hoje aberto no mock).
- [ ] Layout mobile "de verdade" (hoje: não quebra, mas é desktop primeiro).
- [ ] Nome da marca ("Placas Nerd" é provisório; muda só em `src/config/brand.ts`).
- [ ] Calibração das cores de filamento (hex aproximado; ajustar no admin → Personalização → Cores, a partir de foto da peça).
