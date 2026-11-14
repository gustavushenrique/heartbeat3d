# Preferências de impressão 3D

> Impressora: Bambu Lab A1 com AMS Lite · Fatiador: Bambu Studio · Bico: 0.4 mm
> Placas de impressão (PEI): **lisa, texturizada, efeito fibra de carbono e diamante**, os
> quatro acabamentos da loja.
>
> Trazido de `~/projetos/3D/preferencias-impressao-3d.md` em 14/11/2026 e adaptado às peças
> da Heartbeat 3D. A partir daqui, **este é o arquivo vivo**.

**Legenda:** ⏳ = valor de partida, ainda não testado · ✅ = confirmado na sua impressora.
Troque o ⏳ por ✅ quando confirmar, e anote no `ORIGEM.md` do produto o que funcionou nele.

---

## Para as peças da loja

Como as preferências gerais abaixo se aplicam ao que a loja vende.

### Placas e chaveiros: a primeira camada é a vitrine

Todas as placas e chaveiros são impressos **de cabeça para baixo** (decisão de 12/11): a face
da frente é a que encosta na placa PEI, e o acabamento dela (lisa, texturizada, fibra,
diamante) vem da placa. Texto e borda ficam **rentes, sem relevo**: o AMS troca a cor nas
primeiras camadas.

Consequências práticas:

- **A seção [Primeira camada](#primeira-camada) é o acabamento do produto**, não só a adesão.
  Linha mal assentada vira defeito visível na frente da placa.
- **Placa PEI limpa é obrigatória** antes de cada placa da loja: digital de dedo aparece na
  face pronta.
- **Alisamento (ironing) não serve para a frente** dessas peças, porque a frente é a camada
  de baixo. Ligar alisamento nelas só aumenta o tempo. Deixe desligado.
- **Troca de cor nas primeiras camadas:** conferir no fatiador a torre de purga e o volume de
  purga entre as cores, para a cor do texto não "sujar" a base. ⏳ Valores a definir no
  teste de impressão de cada paleta (Dark Mode, Deep Blue, Light Mode, Build Passing).
- **Cada placa PEI pode pedir ajuste próprio** na primeira camada. Os valores da seção
  abaixo são para a **texturizada**; lisa, fibra e diamante ⏳ a testar.

### Acessórios: o topo é a vitrine

Suportes, organizadores, porta-copos e tampas mostram o **topo**. Neles valem o
[alisamento](#alisamento-ironing) (topos planos) e os [suportes](#suportes) quando houver
saliência.

### PETG

O abridor de garrafa e lata é **100% PETG**, e o PETG é a opção "reforçada" de vários
produtos. Além do que já está nas seções abaixo:

- Ventilador a 100% nas saliências pode enfraquecer a união entre camadas: baixar para
  60–80% ([Resfriamento de saliências](#resfriamento-de-saliências-overhang)).
- **PETG pode grudar demais na PEI lisa** e arrancar lascas da placa ao soltar. Usar na
  texturizada, ou aplicar uma camada fina de cola em bastão como separador na lisa. ⏳ testar.
- Temperaturas de bico e mesa do PETG ⏳ a definir na tabela de [Filamento](#filamento).

### O que vai para o cadastro do produto

Depois do teste de impressão de cada produto (cronograma de 3 por dia útil), anote no
`ORIGEM.md` da pasta dele e, mais tarde, no cadastro do admin:

- placa PEI usada (= acabamento), material, altura de camada, ajustes fora do padrão;
- **gramas de filamento** e **minutos de impressão** por opção (alimentam o estoque estimado
  e a calculadora de preço);
- peso da peça pronta e medidas para a embalagem (alimentam o frete).

---

## Primeira camada

> **A mais importante da impressão:** se ela não gruda, nada mais dá certo. O objetivo é a
> primeira camada sair **achatada, colada e firme** na placa, sem descolar nas pontas. Nas
> placas e chaveiros da loja, ela também é a **face da frente** da peça.

![Comparação entre primeira camada mal assentada, com linhas redondas e buracos, e bem assentada, com linhas achatadas e coladas na placa](imagens/primeira-camada.svg)

**Configuração no Bambu Studio** (PLA · placa texturizada)

| Onde fica | Opção | Valor | O que causa na peça | Testado |
|---|---|---|---|---|
| Filamento → Temperatura da mesa | Placa PEI texturizada · primeira camada | **65 °C** | Plástico fica mole por mais tempo e gruda melhor | ⏳ |
| Filamento → Temperatura do bico | Primeira camada | **220 °C** | Plástico mais fluido entra nas texturas da placa | ⏳ |
| Filamento → Resfriamento | Ventoinha da camada inicial → Pela primeira vez · Velocidade do ventilador | **1 camada · 0%** (padrão) · **3 camadas** em peças com base fina | O ventilador fica desligado nessas camadas, o plástico esfria devagar e não levanta a beirada | ⏳ |
| Filamento → Resfriamento | Aumento linear para | **0** (padrão) · **3 camadas** em peças com base fina | Depois das camadas sem ventilador, ele vai ligando aos poucos em vez de entrar forte de uma vez | ⏳ |
| Qualidade → Altura de camada | Altura da primeira camada | **0.2 mm** | Camada firme, que tolera pequenas variações da mesa | ⏳ |
| Qualidade → Largura de linha | Primeira camada | **0.5 mm** | Linha mais larga que o bico (0.4) dá mais área de contato | ⏳ |
| Velocidade | Primeira camada | **30–40 mm/s** | Mais devagar, o plástico assenta antes do bico seguir. É o ajuste que mais faz diferença | ⏳ |
| Outros → Adesão à mesa | Tipo de brim | **Automático** (peças comuns) · **Somente externo** (peças altas, para liberar a largura) | Aumenta a área presa nas pontas e cantos, onde a peça costuma descolar | ⏳ |
| Outros → Adesão à mesa | Largura do brim | **5 mm** (padrão) · **8 mm** em peças altas | Quanto mais largo, mais firme. Só dá para editar quando o tipo não é Automático | ⏳ |
| Qualidade | Compensação de pé de elefante | **0.15 mm** | Evita que a base fique "esparramada" por ter sido esmagada | ⏳ |

> Nas placas e chaveiros, o **brim** marca a borda da face da frente. Prefira sem brim, se a
> peça grudar bem sem ele; se precisar, use o menor que segure. ⏳ testar.

**Antes de imprimir (pesa tanto quanto a configuração)**
- **Limpe a placa** com água morna e detergente neutro e seque bem. Gordura dos dedos é a
  maior causa de peça descolando, e nas placas da loja aparece na face pronta. Não toque na
  área de impressão depois.
- Deixe ligado o **nivelamento automático da mesa** antes de cada impressão.
- Peças com **pouca base** (pés de figuras, pontas finas) precisam de brim, mesmo com tudo
  ajustado.

**Observações**
- **Como testar:** imprima um quadrado fino (uma camada só) ou um teste de primeira camada do
  MakerWorld. As linhas devem ficar **coladas e levemente achatadas**, sem buracos entre elas
  e sem ondulações.
- **Linhas redondas com espaço entre elas:** bico longe da placa ou velocidade alta. Baixe a
  velocidade e limpe a placa.
- **Linhas onduladas ou transparentes:** bico perto demais. Rode a calibração da impressora
  de novo.
- **Peça grudando demais e difícil de tirar:** espere a placa esfriar e flexione levemente.
  Na placa texturizada o PLA solta sozinho quando esfria.

---

## Filamento

| Cor | Material | Marca | Temp. do bico | Temp. da mesa | Temp. 1ª camada | Temp. demais camadas | Ventilação | Retração | Fluxo | Alisamento (velocidade / fluxo) |
|---|---|---|---|---|---|---|---|---|---|---|
| Preto | PLA | 3D Lab | | | | | | | | 60 mm/s / 30% ✅ |
| | | | | | | | | | | |
| | PETG | | | | | | | | | |

> Uma linha por cor e material que a loja usa (as cores do admin → Personalização). O
> alisamento 60 mm/s / 30% foi o melhor resultado no teste de ironing ("calibracao de
> fluxo.3mf") com o **preto**; outras cores ou marcas podem precisar de ajuste.

### Resfriamento de saliências (overhang)

> **Bom para partes em balanço:** queixos, braços abertos, beiradas, arcos e a parte de baixo
> de esferas. Quando a camada começa a ficar "no ar", o ventilador vai para o máximo, o
> plástico endurece mais rápido e não cai nem enrola.

![Parede em balanço com 25% da linha sem apoio e o ventilador indo a 100%](imagens/resfriamento-saliencia.svg)

**Configuração no Bambu Studio** (configurações do filamento)

| Onde fica | Opção | Valor | O que causa na peça |
|---|---|---|---|
| Filamento → Resfriamento | Limite de saliência de resfriamento | **25%** | Define quando a linha conta como saliência: quando 25% ou mais da largura dela fica sem camada embaixo |
| Filamento → Resfriamento | Velocidade do ventilador para saliências | **100%** | Nessas partes o ventilador vai ao máximo, e a saliência sai mais firme e sem fios caídos |

**Observações**
- Fica salvo no **perfil do filamento**, então vale para toda peça impressa com ele. Salve o
  perfil depois de alterar.
- **Valor menor** (ex.: 10%) liga o ventilador forte mais cedo, mesmo em inclinações suaves.
  **Valor maior** (ex.: 50%) só liga em saliências bem acentuadas.
- Funciona bem com **PLA**. Com **PETG**, ventilador a 100% pode enfraquecer a união entre
  camadas; se acontecer, baixe para 60–80%.

---

## Alisamento (ironing)

> **Bom para superfícies planas:** deixa a peça com um acabamento melhor. Depois da última
> camada, o bico quente passa de novo por cima soltando só 30% de material, preenche os
> sulcos entre as linhas e deixa o topo liso. **Na loja: só em acessórios com topo à vista.
> Nunca na frente de placas e chaveiros**, que é a camada de baixo.

![Corte da peça mostrando o preenchimento, as 9 camadas de topo e o bico alisando a superfície](imagens/alisamento-corte.svg)

As 9 camadas de topo formam uma base sólida e grossa. Sem elas, o padrão do preenchimento
aparece por baixo (*pillowing*) e o bico não tem onde alisar.

**Configuração no Bambu Studio**

| Onde fica | Opção | Valor |
|---|---|---|
| Qualidade → Engomar | Tipo de engomar | **Superfícies superiores** |
| Qualidade → Engomar | Velocidade de passar ferro | **60 mm/s** |
| Qualidade → Engomar | Fluxo de passar ferro | **30%** |
| Força → Camadas superiores/inferiores | Camadas de casca superior | **9** (9 × 0,2 mm = 1,8 mm) |

**Onde usar**

| | Tipo de peça | Por quê |
|---|---|---|
| ✅ Ideal | Tampas de caixas e organizadores | Topo grande e plano, que é o que fica à vista |
| ✅ Ideal | Porta-copos e bases | Superfície lisa e fácil de limpar |
| ✅ Ideal | Placas impressas **de frente para cima** (não é o caso das da loja) | Fundo liso destaca as letras |
| ❌ Evite | **Placas e chaveiros da loja** (impressos de cabeça para baixo) | O topo é o verso; a frente já sai lisa ou texturizada pela placa PEI |
| ❌ Evite | Topos curvos ou inclinados (esferas, cúpulas) | Não há superfície plana para alisar, só aumenta o tempo |
| ❌ Evite | Miniaturas e figuras | Pouca área plana, e pode apagar detalhes |

> ⏱️ **Custo:** o alisamento aumenta o tempo de impressão, mais ainda em peças com topo
> grande. Ligue só quando o topo fica à vista. O tempo extra entra nos minutos de impressão
> da opção, e portanto no preço.

Versão interativa: [alisamento.html](alisamento.html) · [online](https://claude.ai/artifact/Wu2Bhwkddp75p6tvgqaFuJ)

---

## Superfícies curvas (esferas, cúpulas, pokébola)

> **Bom para peças redondas:** em curvas o alisamento não funciona, porque o problema são os
> "degraus" entre as camadas. Aqui o objetivo é deixar esses degraus menores e esconder a
> costura, para a curva ficar mais lisa e contínua.

![Comparação entre camada fixa, com degraus no topo, e altura de camada variável, que acompanha a curva](imagens/superficies-curvas.svg)

**Configuração no Bambu Studio**

| Onde fica | Opção | Valor | O que causa na peça |
|---|---|---|---|
| Selecione a peça → barra de ferramentas de cima → ícone **Altura de camada variável** | Adaptativa → Suavizar | **Ligado** | Camadas finas nas curvas e grossas nas laterais retas. Curva mais lisa sem dobrar o tempo |
| Qualidade → Costura | Posição da costura | **Traseira** | Esconde a "cicatriz" vertical onde cada camada começa e termina |
| Qualidade → Costura | Substituir configuração de costura de cachecol de filamento | **Marcado** | Libera o tipo de costura de cachecol (*scarf seam*) só para esta peça, sem mexer no perfil do filamento |
| Qualidade → Costura | Tipo de costura de cachecol | **Contorno** | Faz a emenda das paredes externas em rampa, deixando a costura quase invisível |
| Qualidade → Costura | Altura inicial da costura · Lacuna de declive de lenço · Comprimento da costura | **10% · 0 · 10 mm** (padrão) | Formato da rampa. Os padrões funcionam bem, não precisa mexer |
| Qualidade → Costura | Aplicação de costura de cachecol inteligente | **Marcado** (padrão) · limiar **155°** | Usa a rampa só nas curvas suaves. Em cantos vivos, a costura fica escondida no canto |
| Velocidade → Parede externa | Velocidade | **Padrão (200 mm/s)** · **120 mm/s** só em peças pequenas | Mais devagar = linhas mais regulares na curva. ⚠️ Aumenta muito o tempo: na máscara do Slipknot, 40 mm/s + altura variável levou de 7 h para 15 h |

**Peças com parte plana (ex.: botão da pokébola)**

| Onde fica | Opção | Valor | O que causa na peça |
|---|---|---|---|
| Qualidade → Engomar | Alisamento | **Superfícies superiores · 60 mm/s · 30%** | Deixa liso só o que for plano |
| Força → Camadas superiores/inferiores | Padrão de superfície superior | **Concêntrico** | Linhas em círculo, que acompanham o formato redondo |

**Observações**
- **Orientação:** imprima peças redondas cortadas ao meio, com a **face plana na mesa** (a
  pokébola já vem em metades). Assim a parte curva não precisa de suporte.
- **Sem tempo para camada variável?** Use o perfil **0.12 mm** (ou 0.08 mm). Fica liso, mas
  o tempo quase dobra.
- **Alternativa:** a **pele difusa (fuzzy skin)** deixa a superfície texturizada e esconde as
  linhas de camada. Use quando a peça não precisa ser lisa.
- **Acabamento perfeito:** só com pós-processamento (lixa 200 → 800+, primer e pintura).
  **Não se aplica à loja**, que não faz pintura manual (decisão de 13/11).

> ⏱️ **Custo:** a altura de camada variável pode aumentar bastante o tempo em peças grandes.
> No painel dela, puxe a barra de qualidade para o lado da **velocidade** antes de clicar em
> Adaptativo. Depois de fatiar, confira o tempo de cada tipo de linha na legenda da
> pré-visualização.

---

## Suportes

> **Objetivo:** suportes que soltam fácil e marcam menos a peça. Galhos finos tocam a peça em
> poucos pontos, e as folgas em Z e XY deixam o suporte encostado, sem grudar. Na loja: os
> suportes de headset, de controle e de notebook são os candidatos; placas e chaveiros não
> precisam.

![Suporte árvore slim sob um braço em balanço, com distância superior Z de 0,3 mm, 5 camadas de interface e distância XY de 1 mm](imagens/suporte-arvore-slim.svg)

**Configuração no Bambu Studio**

| Onde fica | Opção | Valor | O que causa na peça |
|---|---|---|---|
| Suporte | Tipo | **Árvore slim** | Galhos finos que tocam a peça só onde precisa. Gasta menos material e solta mais fácil |
| Suporte | Ângulo limite | **35°** | Só gera suporte em saliências mais deitadas que 35° em relação à mesa. Partes mais em pé imprimem sozinhas, sem marcas |
| Suporte | Remova pequenas saliências | **Marcado** | Ignora saliências pequenas que imprimem bem sem ajuda. Menos suporte desnecessário e menos pontos para lixar |
| Suporte | Distância superior Z | **0,3 mm** | Folga entre o topo do suporte e a parte de baixo da peça. É a principal: o suporte desgruda fácil e a face apoiada fica menos marcada |
| Suporte | Distância inferior Z | **0,3 mm** | Folga quando o suporte nasce em cima da própria peça (partes ocas, por dentro de máscaras). Não arranca a superfície onde ele apoia |
| Suporte | Camadas de superfície da interface | **5** | Cria uma base densa e lisa onde a peça apoia. A face de baixo sai mais bonita |
| Suporte | Distância X/Y do objeto | **1 mm** | Afasta o suporte das paredes laterais, que não ficam marcadas nem grudadas |
| Suporte | Z substitui X/Y | **Marcado** | Quando as duas folgas conflitam, a Z tem prioridade. O suporte consegue chegar perto de saliências baixas sem deixar parte da peça sem apoio |
| Suporte | Altura da camada de suporte independente | **Marcado** | O suporte é impresso com camadas próprias (mais grossas), separadas das da peça. Imprime mais rápido |

**Observações**
- **Árvore slim** é ideal para figuras, miniaturas e peças orgânicas. Para peças grandes e
  pesadas (como o suporte de headset), os galhos finos podem balançar. Nesse caso, use
  **Árvore forte** ou **Árvore híbrida**.
- **Ângulo limite:** se alguma saliência sair caída ou com fios, baixe para 30°. Se estiver
  gerando suporte demais, suba para 40°.
- **Distância superior Z:** 0,3 mm prioriza soltar fácil. Se a face apoiada ficar caída ou
  com fios, volte para **0,2 mm** (igual à altura da camada), que dá um acabamento melhor,
  mas gruda mais.
- **Remoção:** tire o suporte puxando pelos galhos de baixo para cima, devagar. Um alicate de
  bico fino ajuda nas partes pequenas.
