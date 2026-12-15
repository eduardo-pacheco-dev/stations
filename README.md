# Gestão de ERBs

Sistema CRUD para **Estações Rádio Base (ERBs)** feito com **React + TypeScript**, empacotado em um único HTML e hospedado como **web app do Google Apps Script**, com persistência em **Google Sheets**. A interface segue o **IBM Carbon Design System** (v11) e usa a tipografia **IBM Plex Sans / IBM Plex Mono** embutida no bundle.

## Acesso publicado

- **URL (web app):** https://script.google.com/a/macros/aflengenharia.com/s/AKfycbxbcrXKwf4MV7RtpSUqnFSV52iOe1n6Pk1NQqg4IbPDHBF6nzum9XK5BRCyLU9lVg/exec
- **Deployment ID:** `AKfycbxbcrXKwf4MV7RtpSUqnFSV52iOe1n6Pk1NQqg4IbPDHBF6nzum9XK5BRCyLU9lVg`
- **Script ID:** `1jd0rwVGQrEp2mS64xo4o2uskmFmv9wy-CJN-IvRqRc4db_7V3hoIMdNU`
- **Acesso:** `DOMAIN` (somente contas `@aflengenharia.com`), executando como `USER_DEPLOYING`.

> **Primeira execução / autorização:** o web app acessa o Google Sheets em nome do deployador. Se ao abrir a URL aparecer “Você precisa ter acesso”, entre com a conta `eduardo@aflengenharia.com`, abra o editor do Apps Script, selecione a função `listarErbs` e clique em **Executar** para concluir a autorização uma única vez. Depois disso o endereço funciona normalmente para os usuários do domínio.

## Funcionalidades

- **Identificação da estação:** cada ERB tem **Site ID** e **End ID** (códigos de identificação obrigatórios), além do código interno `ERB-0001` gerado pelo sistema. Os campos opcionais **Detentora** (empresa detentora, até 100 caracteres) e **ID Detentora** (código da detentora, até 60 caracteres) ficam disponíveis no cadastro, na edição, nos detalhes, na busca, na tabela e na importação em massa.
- **Latitude e longitude em dois formatos:** aceitam graus decimais (ex.: `-23,5505`) ou graus/minutos/segundos (ex.: `-23° 33' 1,8"` ou `23°33'1,8"S`). O formulário mostra a conversão para o formato oposto e os detalhes exibem os dois formatos; a planilha guarda sempre graus decimais.
- **Listagem** paginada (10, 20 ou 50 itens por página) com ordenação por Site ID, End ID, operadora, status e data de atualização. A filtragem, a ordenação, o resumo e a paginação são calculados no servidor: o navegador recebe somente a página atual, sem carregar todas as ERBs de uma vez.
- **Busca** tolerante a acentos e caixa em Site ID, End ID, código interno, operadora, Detentora, ID Detentora, tecnologia, endereço, cidade, UF, CEP, bandas e tipo de estrutura.
- **Filtros** combináveis por status, operadora e UF, com contagem de resultados e limpeza em um clique.
- **Página de configurações** (`#configuracoes`): adicionar e remover **operadoras**, **tecnologias** e **status** sem alterar código. As listas alimentam automaticamente formulários, filtros, validações de planilha e cores das tags.
- **Importação em massa com status** (`#importar`): upload de planilhas `.xlsx`, `.xls` ou `.csv` com pré-visualização, validação linha a linha, envio em lotes de 25, barra de progresso, status de cada etapa (`Aguardando arquivo`, `Lendo arquivo`, `Pronto para importar`, `Importando`, `Concluído`, `Concluído com erros`, `Cancelado`, `Erro`), contadores, cancelamento, tabela de erros e relatório CSV para correção. Inclui modelos `.xlsx` e `.csv` para download.
- **Resumo** em tiles: total de ERBs, ativas, em manutenção e inativas (com planejadas e percentuais).
- **Cadastro e edição** em modal com seções (Identificação, Localização, Dados técnicos), validação campo a campo, máscara de CEP, contador de caracteres e prevenção de envio duplicado.
- **Busca automática de endereço:** ao digitar um CEP completo o endereço é preenchido pelo ViaCEP; ao sair dos campos de latitude/longitude com ambas válidas, o endereço é preenchido pelo Photon/OpenStreetMap. A busca é assíncrona, cancelável, com cache em memória e avisos que nunca bloqueiam o preenchimento manual.
- **Página de detalhes da estação** (`#estacoes/ERB-0001`): página dedicada e responsiva com identificação, localização, **mapa OpenStreetMap** com marcador nas coordenadas da ERB, dados técnicos, **seção de comentários** (histórico de anotações por ERB, com adição de novos comentários), observações e timestamps, além de ações para voltar à listagem, editar e excluir. O endereço pode ser recarregado ou compartilhado diretamente; o mapa oferece link para abrir no OpenStreetMap e botões para copiar as coordenadas e o link do Google Maps do local. Os comentários são persistidos na aba `Comentarios` da planilha, com autor (e-mail do usuário ativo quando disponível), data/hora e limite de 1000 caracteres.
- **Exclusão** com modal de confirmação e aviso de ação irreversível.
- **Estados** de carregamento (skeleton), erro com nova tentativa, base vazia e busca sem resultados.
- **Notificações** (toasts) de sucesso e erro, acessíveis por teclado.
- **Layout responsivo**: tabela com rolagem horizontal interna no celular, filtros e formulário em coluna única, tiles em 2×2 e modais em tela cheia.

## Arquitetura

```
.
├─ apps-script/              # Publicado pelo clasp (rootDir do .clasp.json)
│  ├─ appsscript.json        # Manifesto do Apps Script (V8, webapp DOMAIN/USER_DEPLOYING)
│  ├─ Code.gs                # Backend: doGet + CRUD + validação + acesso à planilha
│  └─ Index.html             # Build single-file gerado pelo Vite (não editar à mão)
├─ src/
│  ├─ components/            # React (Carbon): tabela, modais, ConfigPage, ImportPage...
│  ├─ lib/                   # Regras puras: validação, coordenadas, opções, importação (CSV/XLSX), filtros...
│  ├─ services/
│  │  ├─ api.ts              # Adaptador google.script.run (envelopes ok/error)
│  │  ├─ mockApi.ts          # Backend de demonstração em localStorage (somente dev/testes)
│  │  ├─ geocoding.ts        # Busca de endereço por CEP (ViaCEP) e coordenadas (Photon/OSM)
│  │  └─ errors.ts           # ApiError e extração de mensagens
│  ├─ styles/index.scss      # Carbon (imports seletivos), IBM Plex e estilos do app
│  ├─ App.tsx                # Navegação por hash (#estacoes/#configuracoes), estado e fluxos CRUD
│  └─ types.ts / constants.ts
├─ tests/
│  ├─ server.test.mjs        # Testes do Code.gs com mock de SpreadsheetApp/LockService
│  └─ e2e/                   # Playwright: fluxos completos em desktop e mobile
├─ scripts/finalize-build.mjs# Renomeia o HTML gerado para Index.html
├─ index.html                # Entrada do Vite (desenvolvimento)
└─ vite.config.ts            # Build single-file para apps-script/Index.html
```

### Fluxo de dados

1. O navegador abre o web app; `doGet()` devolve `Index.html` (JS, CSS e fontes em um só arquivo).
2. O front-end chama `google.script.run.consultarErbs` para obter apenas a página atual da listagem (com busca, filtros, ordenação, paginação e resumo resolvidos no servidor), `criarErb/atualizarErb/excluirErb`, `obterErb`, `listarComentarios/adicionarComentario`, `importarErbs` (lotes da importação em massa) e, para as listas configuráveis, `obterConfiguracoes/adicionarOpcao/removerOpcao` (que também devolvem a contagem de uso por opção). A função `listarErbs` continua disponível na API para leitura completa quando necessário, mas não é usada pela listagem principal.
3. O backend valida e normaliza os dados, adquire um `LockService` lock e grava/lê as abas `ERBs`, `Configuracoes` e `Comentarios` da planilha.
4. As funções públicas retornam sempre um envelope `{ ok: true, data }` ou `{ ok: false, error: { code, message, fields } }`; o front-end converte `error.fields` em erros por campo do formulário.
5. A navegação entre **Estações** e **Configurações** usa o hash da URL (`#estacoes` / `#configuracoes`), sem roteador externo.
6. No formulário, o navegador consulta diretamente o **ViaCEP** (CEP) e o **Photon/OpenStreetMap** (coordenadas) para preencher o endereço; nenhum desses serviços exige chave de API.

### Busca automática de endereço

A lógica fica em `src/services/geocoding.ts` e é integrada ao `ErbFormModal`:

- **CEP (ViaCEP):** dispara 400 ms depois que os 8 dígitos são digitados. Preenche `logradouro`, `cidade` e `uf`. Para CEPs genéricos (sem logradouro), preenche apenas cidade e UF e preserva o logradouro digitado. Um CEP não encontrado ou uma falha de rede exibem um aviso ao lado do formulário, sem marcar o campo como inválido.
- **Coordenadas (Photon / OpenStreetMap):** dispara 350 ms após o `blur` de latitude ou longitude, somente quando as duas coordenadas estão válidas (em decimal ou em graus). Preenche `logradouro`, `cidade`, `uf` e `cep`; o `numero` só é preenchido quando está vazio (o valor digitado pelo usuário é preservado). Coordenadas fora do Brasil, resultados vazios e falhas de rede exibem um aviso e mantêm os campos como estavam.
- **Concorrência e cache:** cada nova consulta cancela a anterior (`AbortController` + timers), então respostas antigas não sobrescrevem dados mais recentes. Resultados bem-sucedidos ficam em cache em memória por CEP ou por par de coordenadas.
- **Privacidade e disponibilidade:** as consultas saem do navegador do usuário para os serviços públicos ViaCEP (Brasil) e Photon/OpenStreetMap (dados © OpenStreetMap contributors, ODbL). É necessário acesso à internet; sem conexão, o formulário continua funcionando com preenchimento manual. Não é necessária nenhuma permissão adicional no Apps Script.

### Coordenadas: graus decimais ou graus/minutos/segundos

A conversão e a validação ficam em `src/lib/coordinates.ts`:

- **Entrada decimal:** `-23,5505`, `-23.5505`, `+12.5`, `23.5505 S`, `46,6333 W` (também aceita `O` para oeste e `L` para leste).
- **Entrada em graus:** `-23° 33' 1,8"`, `23°33'1.8"S`, `23 33 1.8 S`, `23:33:1.8`, `-23° 33.03'` (graus/minutos decimais) e `-23,5°`. São aceitos os símbolos tipográficos `º`, `’` e `”`, hemisfério no início ou no fim (`N/S/E/W/O/L`) e vírgula ou ponto como separador decimal.
- **Regras:** minutos e segundos precisam estar entre 0 e 60; graus com minutos/segundos devem ser inteiros; sinal e hemisfério não podem se contradizer (ex.: `-23° N` é rejeitado); latitude limitada a −90…90 e longitude a −180…180.
- **Exibição:** ao digitar um valor válido, o campo mostra a equivalência (`Graus: 23°33'42,062"S` ou `Decimal: -23,550500°`). O modal de detalhes mostra cada coordenada em graus decimais e em DMS (ex.: `-23,561684° · 23° 33' 42,062" S`).
- **Persistência:** independentemente do formato digitado, a planilha e a API continuam recebendo números em graus decimais; a busca reversa de endereço usa o valor já convertido.

### Persistência no Google Sheets

A planilha é escolhida nesta ordem:

1. Script Property `SPREADSHEET_ID` (use para apontar para uma planilha existente sua);
2. Planilha vinculada ao script, quando o script é container-bound;
3. Planilha **“Base de ERBs — Gestão de Estações”**, criada automaticamente na primeira execução no Drive do deployador e registrada na Script Property `ERB_SPREADSHEET_ID`.

A planilha contém três abas gerenciadas pelo app: `ERBs` (registros), `Configuracoes` (listas configuráveis) e `Comentarios` (comentários por ERB, com colunas `id`, `erbId`, `autor`, `texto` e `criadoEm`; criada automaticamente na primeira consulta de comentários). A aba `ERBs` é criada com cabeçalho estilizado, linha congelada, validações de lista, formatação condicional de status e colunas de texto formatadas como texto puro. O contador de códigos fica em `ERB_LAST_ID` e nunca reutiliza um código após exclusão (o próximo é `max(maior ID existente, contador) + 1`).

| Coluna | Campo | Observações |
| --- | --- | --- |
| A | `id` | Código interno `ERB-0001`, `ERB-0002`… gerado pelo servidor |
| B | `siteId` | **Site ID** — obrigatório, até 100 caracteres |
| C | `endId` | **End ID** — obrigatório, até 100 caracteres |
| D | `operadora` | Lista configurável (padrão: Vivo, Claro, TIM, Oi, Algar Telecom, Outra) |
| E | `tecnologia` | Lista configurável (padrão: 5G NR, 4G LTE, 3G UMTS, 2G GSM, NB-IoT) |
| F | `status` | Lista configurável (padrão: Ativa, Em manutenção, Inativa, Planejada) |
| G | `detentora` | **Detentora** — opcional, até 100 caracteres |
| H | `idDetentora` | **ID Detentora** — opcional, até 60 caracteres |
| I–L | `logradouro`, `numero`, `cidade`, `uf` | Logradouro, cidade e UF obrigatórios |
| M | `cep` | Opcional; normalizado para `00000-000` |
| N–O | `latitude`, `longitude` | Obrigatórias e persistidas em graus decimais; aceitam entrada decimal ou DMS no formulário. Latitude −90…90, longitude −180…180 |
| P–Q | `tipoEstrutura`, `altura` | Tipo obrigatório; altura opcional (0 < m ≤ 300) |
| R | `bandas` | Opcional, até 120 caracteres |
| S | `dataAtivacao` | Opcional, `aaaa-mm-dd` (aceita datas futuras) |
| T | `observacoes` | Opcional, até 1000 caracteres, com quebras de linha |
| U–V | `criadoEm`, `atualizadoEm` | ISO 8601 em UTC, gerados pelo servidor |

**Migração automática:** abas de versões anteriores são convertidas na primeira leitura, de forma idempotente e sob o lock do script, preservando os dados existentes:

- **Formato inicial (19 colunas, com `nome` e sem `endId`):** `nome` passa a ser `siteId`, `endId` é inserido em C e `detentora`/`idDetentora` em G/H.
- **Formato imediatamente anterior (20 colunas, sem Detentora/ID Detentora):** `detentora` e `idDetentora` são inseridos em G/H e as demais colunas são deslocadas em bloco.

Nos registros migrados, End ID, Detentora e ID Detentora ficam vazios até serem preenchidos em uma edição (os dois últimos são opcionais). Se a aba `ERBs` já existir com dados e o cabeçalho não corresponder às 22 colunas atuais nem a um dos formatos anteriores, o backend retorna `CONFIG_ERROR` em vez de sobrescrever dados.

#### Aba `Configuracoes`

| Coluna | Conteúdo |
| --- | --- |
| A | `tipo` — `operadora`, `tecnologia` ou `status` |
| B | `valor` — texto exibido no app (até 60 caracteres, sem vírgulas) |
| C | `criadoEm` — ISO 8601 em UTC |

- Criada automaticamente com os valores padrão na primeira leitura; se uma lista for esvaziada manualmente na planilha, os padrões dela são repostos.
- As opções são adicionadas/removidas pela página **Configurações**. Duplicatas são bloqueadas sem diferenciar maiúsculas/minúsculas nem acentos.
- **Remoção bloqueada:** não é permitido remover a última opção de uma lista nem uma opção usada por alguma ERB (`LAST_OPTION` / `OPTION_IN_USE`). A página mostra quantas ERBs usam cada opção.
- Ao adicionar/remover, as validações de lista da aba `ERBs` são atualizadas e, para status, as regras de formatação condicional são recalculadas (status personalizados recebem cores de fallback da paleta Carbon).
- `tipoEstrutura` e `uf` continuam sendo listas fixas do sistema.

### Importação em massa (`#importar`)

A página **Importar** é acessível pelo menu do cabeçalho (ou pelo ícone de upload no celular) e funciona em duas etapas: primeiro o arquivo é lido e pré-visualizado no navegador; depois o usuário confirma e acompanha o status do envio.

- **Formatos aceitos:** `.xlsx`, `.xls` e `.csv` (até 5 MB e 1.000 linhas de dados por arquivo). O CSV aceita separadores `;`, `,` ou tabulação e codificação UTF-8 ou Windows-1252.
- **Modelos:** `Baixar modelo (.xlsx)` gera uma planilha com a aba `ERBs` (somente cabeçalho) e a aba `Instruções` (regras e exemplo de cada coluna); `Baixar modelo (.csv)` gera o cabeçalho separado por `;` com BOM.
- **Colunas:** Site ID, End ID, Operadora, Tecnologia, Status, Detentora, ID Detentora, Logradouro, Número, Cidade, UF, CEP, Latitude, Longitude, Tipo de estrutura, Altura (m), Bandas, Data de ativação e Observações (19 colunas no total; Detentora e ID Detentora são opcionais e arquivos antigos sem essas colunas continuam aceitos). São aceitos os rótulos do modelo ou aliases sem acento/caixa (`site_id`, `end_id`, `id_detentora`, `tipo_estrutura` etc.); colunas desconhecidas são ignoradas e informadas na pré-visualização.
- **Cabeçalho:** pode estar na primeira linha ou abaixo de linhas de título (buscado nas 15 primeiras linhas). Colunas obrigatórias ausentes ou duplicadas geram status **Erro** antes do envio.
- **Normalização automática antes da validação:** Operadora, Tecnologia, Status e Tipo de estrutura são associados às listas configuradas sem diferenciar caixa/acentos; CEP numérico sem zero à esquerda é completado; datas `dd/mm/aaaa` viram `aaaa-mm-dd`; altura com unidade (`42 m`) é convertida para metros; latitude/longitude aceitam graus decimais ou DMS.
- **Validação e envio:** cada linha é validada com as mesmas regras do cadastro individual. Linhas inválidas não são enviadas e já entram no relatório; as válidas são enviadas em lotes de 25 pela função `importarErbs`, que valida novamente no servidor, reserva os códigos internos em sequência e grava o lote em bloco sob lock. Linhas vazias são ignoradas.
- **Status do upload:** card dedicado com etiqueta de status, mensagem da etapa, barra de progresso (`X de Y linhas processadas (%)`), contadores (Total, Importadas, Com erro, Pendentes), botão **Cancelar importação** durante o envio e **Nova importação** ao final. O status é mantido na página; recarregar ou sair da página interrompe os lotes seguintes (o lote já em andamento é concluído e incorporado à listagem).
- **Resultado parcial:** ao final, linhas válidas já estão cadastradas mesmo quando há erros. As linhas com erro aparecem em uma tabela com número da linha, Site ID, End ID e a descrição completa do problema, e podem ser baixadas em `relatorio-erros-importacao.csv` para correção.
- **Sem recursos extras no Apps Script:** toda a leitura de CSV/XLSX é feita no navegador com a biblioteca SheetJS (`xlsx`); o servidor recebe apenas objetos já estruturados e usa a planilha existente, sem nova aba, gatilho ou permissão.

## Desenvolvimento local

Requisitos: Node.js 22+ (Vite 8) e npm.

```bash
npm install
npm run dev      # http://127.0.0.1:5173 — usa o mock em localStorage (22 ERBs de exemplo)
```

Em `npm run dev`, sem `google.script.run` disponível, o app usa automaticamente `src/services/mockApi.ts` (os dados ficam no `localStorage` do navegador e não vão para o Google Sheets). Para forçar o mock em outro build, use `VITE_DATA_SOURCE=mock`. O build de produção publicado no Apps Script **não** usa o mock.

Scripts disponíveis:

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor Vite com backend de demonstração |
| `npm run typecheck` | `tsc --noEmit` (TypeScript estrito) |
| `npm test` | Testes unitários (Vitest) de validação, filtros, ordenação e resumo |
| `npm run test:server` | Testes do backend (`Code.gs`) com mocks do Apps Script |
| `npm run test:e2e` | Playwright (Chromium) em desktop e mobile — inicia o Vite se necessário |
| `npm run build` | Typecheck + build single-file em `apps-script/Index.html` |
| `npm run push` | Build + `clasp push` |
| `npm run deploy` | Build + `clasp push` + `clasp deploy` (cria um novo deployment) |

## Build e publicação no Google Apps Script

O build usa `vite-plugin-singlefile`: todo o JavaScript, o CSS do Carbon e as quatro fontes IBM Plex (WOFF2 em base64) são embutidos em `apps-script/Index.html` (~1,8 MB). O CSS do Carbon é importado de forma seletiva em `src/styles/index.scss` para manter o arquivo enxuto (importar todos os componentes passaria de 4 MB).

Pré-requisito para publicar: `npm install -g @google/clasp` e `clasp login` com uma conta que tenha acesso ao projeto.

```bash
npm run build
npx clasp push --force
npx clasp deploy -i AKfycbxbcrXKwf4MV7RtpSUqnFSV52iOe1n6Pk1NQqg4IbPDHBF6nzum9XK5BRCyLU9lVg \
  -d "Produção — Gestão de ERBs"
```

Observações:

- `.clasp.json` usa `"rootDir": "apps-script"`; somente `appsscript.json`, `Code.gs` e `Index.html` são enviados.
- Se o `clasp push` responder `Skipping push` após alterar o manifesto, use `npx clasp push --force`.
- O acesso e a identidade de execução ficam em `apps-script/appsscript.json`:

  ```json
  "webapp": {
    "access": "DOMAIN",
    "executeAs": "USER_DEPLOYING"
  }
  ```

  Para liberar a outros públicos, troque `access` por `ANYONE` (qualquer conta Google), `MYSELF` (somente o deployador) ou `ANYONE_ANONYMOUS` (qualquer pessoa com o link — **não recomendado**, pois o app não possui autenticação própria e todas as escritas usam as permissões do deployador). Depois faça `push --force` e um novo `deploy`.
- Para trocar a planilha de dados, defina a Script Property `SPREADSHEET_ID` em **Configurações do projeto → Propriedades do script** (ou use uma planilha vinculada). A aba `ERBs` é criada automaticamente nela se não existir.
- Para atualizar o código de um deployment existente, informe `-i <deploymentId>`; sem `-i`, o `clasp deploy` cria um novo deployment (e uma nova URL).

## Segurança e confiabilidade

- Validação **no cliente e no servidor** (tipos, listas permitidas, faixas de coordenadas, datas reais, tamanhos e CEP).
- Listas configuráveis validadas nas duas camadas: duplicatas normalizadas (sem caixa/acentos), limite de 60 caracteres, sem vírgulas e proteção contra remoção de opções em uso ou da última opção.
- Importação em massa: o servidor aceita apenas lotes de até 50 linhas, revalida cada linha com as regras completas (inclusive listas configuráveis), neutraliza fórmulas, amplia a aba quando necessário e mantém o lock durante todo o lote. O limite de 1.000 linhas e 5 MB é aplicado no cliente; arquivos maiores devem ser divididos.
- `LockService.getScriptLock()` serializa leituras/escritas para evitar condições de corrida entre usuários.
- Conteúdo de texto iniciado por `=`, `+`, `-`, `@`, tab ou CR é neutralizado antes de ir para a planilha (prevenção de *formula injection*), preservando o valor original na leitura.
- Escrita em lote (`setValues`) e ampliação automática da aba quando o limite de linhas é atingido.
- Erros inesperados são registrados no Cloud Logging e devolvidos ao usuário como mensagem genérica (`INTERNAL_ERROR`), sem expor stack traces.
- **Escopo de acesso:** o app não implementa login próprio; a proteção de acesso é a configuração `webapp.access` do Apps Script. Com `DOMAIN`, somente contas do domínio `aflengenharia.com` conseguem abrir o app, e todas as operações rodam com a conta do deployador.

## Design system

- **IBM Carbon v11** (`@carbon/react` e `@carbon/icons-react`): UI Shell Header, Breadcrumb, Button, IconButton, Tile, Search, Dropdown, DataTable, Pagination, Tag, StructuredList, Modal, InlineNotification, ToastNotification, SkeletonText, TextInput, TextArea.
- **Tema:** `g10` na página (fundo `#f4f4f4`, camadas brancas) e `g100` no cabeçalho, definidos pelos mixins oficiais de tema do Carbon.
- **Tipografia:** IBM Plex Sans (300/400/600) e IBM Plex Mono (400) embutidas via `@font-face`; tokens de tipo do Carbon (`heading-05`, `heading-06`, `heading-03`, `body-01`, `body-02`, `helper-text-01`).
- **Grade e espaçamento:** grid de 12 colunas no formulário (colapsa para coluna única em telas ≤ 671 px), espaçamentos em múltiplos de 8 px e foco visível em todos os controles.
- **Tokens:** as cores customizadas usam variáveis `--cds-*` sempre que possível; os tons de ícones dos tiles seguem a paleta Carbon (azul, verde, amarelo e cinza).

## Solução de problemas

| Sintoma | Causa provável / solução |
| --- | --- |
| “Você precisa ter acesso” ao abrir a URL | Autorização inicial pendente (veja o topo do README) ou conta fora do domínio permitido. |
| `DATABASE_UNAVAILABLE` | `SPREADSHEET_ID` inválido/sem permissão, ou falha ao criar a planilha. Confira a propriedade e as permissões do deployador. |
| `CONFIG_ERROR` | A aba `ERBs` ou `Configuracoes` tem colunas diferentes do esperado e já contém dados. Restaure o cabeçalho ou aponte `SPREADSHEET_ID` para outra planilha. |
| “Opção em uso” ao remover | A operadora, tecnologia ou status é usada por uma ou mais ERBs. Altere/exclua essas ERBs antes de remover a opção. |
| “Última opção da lista” | Cada lista precisa de pelo menos uma opção; adicione outra antes de remover a atual. |
| Importação concluiu com erros | As linhas válidas foram cadastradas e as inválidas não. Baixe o relatório CSV, corrija as linhas apontadas e importe um novo arquivo apenas com elas para evitar duplicar as já cadastradas. |
| Status “Cancelado” com linhas pendentes | O cancelamento ocorre após o lote em andamento terminar. As linhas pendentes não foram enviadas; importe-as em um novo arquivo. |
| `BUSY` | Outra operação está em andamento e o lock não foi obtido em 20 s; tente novamente. |
| A planilha não aparece | Ela é criada no Drive do **deployador** (`eduardo@aflengenharia.com`). O ID fica em `ERB_SPREADSHEET_ID` nas propriedades do script. |
| `Skipping push` no clasp | Use `npx clasp push --force` para reenviar o manifesto e os arquivos. |
