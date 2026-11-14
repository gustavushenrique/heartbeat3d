# Modelos 3D

Arquivos de impressão dos produtos (`.3mf`, `.stl`, `.step`), **sempre versionados**. É daqui
que saem as peças da loja: a versão que imprimiu bem fica registrada no histórico do git.

**Como imprimir:** [`preferencias-impressao-3d.md`](./preferencias-impressao-3d.md)
(primeira camada, filamento, alisamento, superfícies curvas, suportes), com o que vale para
as placas, chaveiros e acessórios da loja.

## Organização

Uma pasta por produto, com o **mesmo slug do catálogo** (`app/mocks/produtos.json` hoje; o
cadastro de produtos do admin depois):

```
modelos-3d/
  http-200-ok/
    http-200-ok_18x9_deep-blue.3mf
    http-200-ok_9x4.5_deep-blue_teste.3mf
    ORIGEM.md
  404-quarto-nao-encontrado/
    ...
```

## Nome dos arquivos

```
<slug>_<opção ou medida>_<paleta ou cor>[_<observação>].<extensão>
```

- **Opção ou medida:** a opção do produto (`essencial`, `padrao`, `premium`) ou a medida em
  cm (`18x9`, com ponto decimal: `9x4.5`).
- **Paleta ou cor:** `deep-blue`, `dark-mode`, `light-mode`, `build-passing`, ou a cor do
  filamento.
- **Observação:** `teste`, `v2`, `petg`. Sem data no nome: a data está no git.
- Tudo em minúsculas, sem acento e sem espaço.

## Origem e licença

Cada pasta de produto tem um `ORIGEM.md` curto, com:

- **Origem:** `PROPRIO`, `CRIAR`, `MAKERWORLD` ou `MAKERWORLD_REMIX`;
- **Link** do modelo original, quando for de terceiros;
- **Licença** conferida: se permite uso comercial e obra derivada (decisão de 12/11: conferir
  antes de vender);
- **Parâmetros que imprimiram bem:** material, acabamento da placa, altura de camada,
  gramas e tempo.

Os mesmos dados vão para o cadastro do produto (origem e licença do modelo 3D, gramas e
minutos por opção), em [`../docs/features/catalogo-e-produtos.md`](../docs/features/catalogo-e-produtos.md),
e a pendência de conferir as licenças é a PN-014 em
[`../docs/pendencias/negocio.md`](../docs/pendencias/negocio.md).
