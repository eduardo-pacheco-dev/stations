# Gestão de ERBs

Sistema CRUD para **Estações Rádio Base (ERBs)** feito com **React + TypeScript**, empacotado em um único HTML e hospedado como **web app do Google Apps Script**, com persistência em **Google Sheets**. A interface segue o **IBM Carbon Design System** (v11) e usa a tipografia **IBM Plex Sans / IBM Plex Mono** embutida no bundle.

## Acesso publicado

- **URL (web app):** https://script.google.com/a/macros/aflengenharia.com/s/AKfycbxbcrXKwf4MV7RtpSUqnFSV52iOe1n6Pk1NQqg4IbPDHBF6nzum9XK5BRCyLU9lVg/exec
- **Deployment ID:** `AKfycbxbcrXKwf4MV7RtpSUqnFSV52iOe1n6Pk1NQqg4IbPDHBF6nzum9XK5BRCyLU9lVg`
- **Script ID:** `1jd0rwVGQrEp2mS64xo4o2uskmFmv9wy-CJN-IvRqRc4db_7V3hoIMdNU`
- **Acesso:** `DOMAIN` (somente contas `@aflengenharia.com`), executando como `USER_DEPLOYING`.

> **Primeira execução / autorização:** o web app acessa o Google Sheets em nome do deployador. Se ao abrir a URL aparecer “Você precisa ter acesso”, entre com a conta `eduardo@aflengenharia.com`, abra o editor do Apps Script, selecione a função `listarErbs` e clique em **Executar** para concluir a autorização uma única vez. Depois disso o endereço funciona normalmente para os usuários do domínio.

## Funcionalidades

- **Listagem** paginada (10, 20 ou 50 itens por página) com ordenação por código, nome, operadora, status e data de atualização.
- **Busca** tolerante a acentos e caixa em nome, código, operadora, tecnologia, endereço, cidade, UF, CEP, bandas e tipo de estrutura.
- **Filtros** combináveis por status, operadora e UF, com contagem de resultados e limpeza em um clique.
- **Resumo** em tiles: total de ERBs, ativas, em manutenção e inativas (com planejadas e percentuais).
- **Cadastro e edição** em modal com seções (Identificação, Localização, Dados técnicos), validação campo a campo, máscara de CEP, contador de caracteres e prevenção de envio duplicado.
- **Detalhes** da estação em modal somente leitura, com todos os campos, endereço completo, coordenadas, notas e timestamps.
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
│  ├─ components/            # Componentes React (Carbon): tabela, toolbar, modais, toasts...
│  ├─ lib/                   # Regras puras: validação, filtros, ordenação, resumo, formatação
│  ├─ services/
│  │  ├─ api.ts              # Adaptador google.script.run (envelopes ok/error)
│  │  ├─ mockApi.ts          # Backend de demonstração em localStorage (somente dev/testes)
│  │  └─ errors.ts           # ApiError e extração de mensagens
│  ├─ styles/index.scss      # Carbon (imports seletivos), IBM Plex e estilos do app
│  ├─ App.tsx                # Estado da tela, filtros, paginação e fluxos CRUD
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
2. O front-end chama `google.script.run.listarErbs/criarErb/atualizarErb/excluirErb`.
3. O backend valida e normaliza os dados, adquire um `LockService` lock e grava/lê a aba `ERBs` da planilha.
4. As funções públicas retornam sempre um envelope `{ ok: true, data }` ou `{ ok: false, error: { code, message, fields } }`; o front-end converte `error.fields` em erros por campo do formulário.

### Persistência no Google Sheets

A planilha é escolhida nesta ordem:

1. Script Property `SPREADSHEET_ID` (use para apontar para uma planilha existente sua);
2. Planilha vinculada ao script, quando o script é container-bound;
3. Planilha **“Base de ERBs — Gestão de Estações”**, criada automaticamente na primeira execução no Drive do deployador e registrada na Script Property `ERB_SPREADSHEET_ID`.

A aba `ERBs` é criada com cabeçalho estilizado, linha congelada, validações de lista, formatação condicional de status e colunas de texto formatadas como texto puro. O contador de códigos fica em `ERB_LAST_ID` e nunca reutiliza um código após exclusão (o próximo é `max(maior ID existente, contador) + 1`).

| Coluna | Campo | Observações |
| --- | --- | --- |
| A | `id` | `ERB-0001`, `ERB-0002`… gerado pelo servidor |
| B | `nome` | Obrigatório, até 100 caracteres |
| C | `operadora` | Vivo, Claro, TIM, Oi, Algar Telecom, Outra |
| D | `tecnologia` | 5G NR, 4G LTE, 3G UMTS, 2G GSM, NB-IoT |
| E | `status` | Ativa, Em manutenção, Inativa, Planejada |
| F–I | `logradouro`, `numero`, `cidade`, `uf` | Logradouro, cidade e UF obrigatórios |
| J | `cep` | Opcional; normalizado para `00000-000` |
| K–L | `latitude`, `longitude` | Obrigatórias; latitude −90…90, longitude −180…180 |
| M–N | `tipoEstrutura`, `altura` | Tipo obrigatório; altura opcional (0 < m ≤ 300) |
| O | `bandas` | Opcional, até 120 caracteres |
| P | `dataAtivacao` | Opcional, `aaaa-mm-dd` (aceita datas futuras) |
| Q | `observacoes` | Opcional, até 1000 caracteres, com quebras de linha |
| R–S | `criadoEm`, `atualizadoEm` | ISO 8601 em UTC, gerados pelo servidor |

Se a aba `ERBs` já existir com dados e o cabeçalho não corresponder exatamente às 19 colunas, o backend retorna `CONFIG_ERROR` em vez de sobrescrever dados.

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
| `CONFIG_ERROR` | A aba `ERBs` tem colunas diferentes do esperado e já contém dados. Restaure o cabeçalho ou aponte `SPREADSHEET_ID` para outra planilha. |
| `BUSY` | Outra operação está em andamento e o lock não foi obtido em 20 s; tente novamente. |
| A planilha não aparece | Ela é criada no Drive do **deployador** (`eduardo@aflengenharia.com`). O ID fica em `ERB_SPREADSHEET_ID` nas propriedades do script. |
| `Skipping push` no clasp | Use `npx clasp push --force` para reenviar o manifesto e os arquivos. |
