/**
 * Gestão de ERBs — backend Google Apps Script
 * ---------------------------------------------------------------------------
 * Disponibiliza o web app (doGet) e as funções de CRUD chamadas pelo front-end
 * através de google.script.run. Os dados são persistidos em uma aba "ERBs" de
 * uma planilha do Google Sheets.
 *
 * Planilha utilizada (nesta ordem de prioridade):
 *   1. ID informado na propriedade de script SPREADSHEET_ID;
 *   2. Planilha vinculada ao script (quando o script é container-bound);
 *   3. Planilha criada automaticamente na primeira execução e registrada na
 *      propriedade de script ERB_SPREADSHEET_ID.
 *
 * Todas as funções públicas retornam um envelope:
 *   { ok: true, data: ... }
 *   { ok: false, error: { code, message, fields } }
 * Assim, erros de validação chegam ao front-end com detalhes por campo.
 */

var ERB_SHEET_NAME_ = 'ERBs';
var ERB_SPREADSHEET_NAME_ = 'Base de ERBs — Gestão de Estações';
var ERB_STORAGE_KEY_ = 'ERB_SPREADSHEET_ID';
var ERB_COUNTER_KEY_ = 'ERB_LAST_ID';
var ERB_LOCK_TIMEOUT_MS_ = 20000;
var ERB_IMPORT_BATCH_LIMIT_ = 50;
var ERB_QUERY_PAGE_SIZES_ = [10, 20, 50];
var ERB_QUERY_SORT_KEYS_ = [
  'id', 'siteId', 'endId', 'operadora', 'tecnologia', 'status', 'detentora',
  'idDetentora', 'cidade', 'uf', 'atualizadoEm'
];

var ERB_HEADERS_ = [
  'id',
  'siteId',
  'endId',
  'operadora',
  'tecnologia',
  'status',
  'detentora',
  'idDetentora',
  'logradouro',
  'numero',
  'cidade',
  'uf',
  'cep',
  'latitude',
  'longitude',
  'tipoEstrutura',
  'altura',
  'bandas',
  'dataAtivacao',
  'observacoes',
  'criadoEm',
  'atualizadoEm'
];

// Estrutura imediatamente anterior (20 colunas, sem detentora/idDetentora).
// Abas existentes com esse cabeçalho recebem as duas novas colunas.
var ERB_PREVIOUS_HEADERS_ = [
  'id',
  'siteId',
  'endId',
  'operadora',
  'tecnologia',
  'status',
  'logradouro',
  'numero',
  'cidade',
  'uf',
  'cep',
  'latitude',
  'longitude',
  'tipoEstrutura',
  'altura',
  'bandas',
  'dataAtivacao',
  'observacoes',
  'criadoEm',
  'atualizadoEm'
];

// Estrutura da versão anterior (campo "nome" em vez de "siteId" e sem "endId").
// Abas existentes com esse cabeçalho são migradas automaticamente.
var ERB_LEGACY_HEADERS_ = [
  'id',
  'nome',
  'operadora',
  'tecnologia',
  'status',
  'logradouro',
  'numero',
  'cidade',
  'uf',
  'cep',
  'latitude',
  'longitude',
  'tipoEstrutura',
  'altura',
  'bandas',
  'dataAtivacao',
  'observacoes',
  'criadoEm',
  'atualizadoEm'
];

// Colunas (1-based) que armazenam texto e por isso recebem formato "@".
// latitude (12), longitude (13) e altura (15) permanecem numéricas.
var ERB_TEXT_COLUMNS_ = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 16, 18, 19, 20, 21, 22];

var ERB_COLUMN_WIDTHS_ = [100, 180, 150, 130, 110, 130, 200, 150, 230, 80, 160, 50, 100, 100, 100, 130, 80, 190, 120, 300, 190, 190];

// Listas fixas (não editáveis pela página de configuração).
var ERB_FIXED_OPTIONS_ = {
  tipoEstrutura: ['Torre', 'Rooftop', 'Monopolo', 'Poste', 'Small Cell', 'Outra'],
  uf: [
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
    'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
    'SP', 'SE', 'TO'
  ]
};

// Listas configuráveis: valores iniciais gravados na aba "Configuracoes"
// quando ela é criada. Depois disso, são gerenciadas pela API de opções.
var ERB_DEFAULT_OPTIONS_ = {
  operadora: ['Vivo', 'Claro', 'TIM', 'Oi', 'Algar Telecom', 'Outra'],
  tecnologia: ['5G NR', '4G LTE', '3G UMTS', '2G GSM', 'NB-IoT'],
  status: ['Ativa', 'Em manutenção', 'Inativa', 'Planejada']
};

var ERB_CONFIG_TYPES_ = ['operadora', 'tecnologia', 'status'];
var ERB_CONFIG_LABELS_ = {
  operadora: 'Operadora',
  tecnologia: 'Tecnologia',
  status: 'Status'
};
var ERB_CONFIG_COLUMNS_ = { operadora: 4, tecnologia: 5, status: 6 };
var ERB_CONFIG_SHEET_NAME_ = 'Configuracoes';
var ERB_CONFIG_HEADERS_ = ['tipo', 'valor', 'criadoEm'];
var ERB_CONFIG_WIDTHS_ = [150, 280, 200];
var ERB_OPTION_MAX_LENGTH_ = 60;

var ERB_COMMENT_SHEET_NAME_ = 'Comentarios';
var ERB_COMMENT_HEADERS_ = ['id', 'erbId', 'autor', 'texto', 'criadoEm'];
var ERB_COMMENT_WIDTHS_ = [100, 110, 220, 500, 190];
var ERB_COMMENT_MAX_LENGTH_ = 1000;
var ERB_COMMENT_COUNTER_KEY_ = 'ERB_LAST_COMMENT_ID';

var ERB_STATUS_COLORS_ = {
  'Ativa': { background: '#defbe6', font: '#0e6027' },
  'Em manutenção': { background: '#fcf4d6', font: '#684e00' },
  'Inativa': { background: '#e0e0e0', font: '#393939' },
  'Planejada': { background: '#e8daff', font: '#491d8b' }
};
var ERB_STATUS_FALLBACK_COLORS_ = [
  { background: '#d0e2ff', font: '#0043ce' },
  { background: '#d9fbfb', font: '#005d5d' },
  { background: '#ffd6e8', font: '#740937' },
  { background: '#f6f2ff', font: '#491d8b' },
  { background: '#fff1f1', font: '#a2191f' },
  { background: '#e5f6ff', font: '#003a6d' }
];

var ERB_LIST_VALIDATIONS_ = [
  { column: 4, configType: 'operadora' },
  { column: 5, configType: 'tecnologia' },
  { column: 6, configType: 'status' },
  { column: 12, options: ERB_FIXED_OPTIONS_.uf },
  { column: 16, options: ERB_FIXED_OPTIONS_.tipoEstrutura }
];

/* ========================================================================== */
/* Entrada do web app                                                         */
/* ========================================================================== */

/**
 * Serve o front-end (HTML único gerado pelo Vite) quando o script é acessado
 * como web app.
 */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Gestão de ERBs')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ========================================================================== */
/* API pública (chamada pelo front-end via google.script.run)                 */
/* ========================================================================== */

/**
 * Lista todas as ERBs cadastradas, ordenadas pelo código.
 * @returns {{ok: boolean, data?: Object[], error?: Object}}
 */
function listarErbs() {
  return runSafely_(function () {
    return withLock_(function () {
      var sheet = getDatabaseSheet_();
      return readAllErbs_(sheet);
    });
  });
}

/**
 * Consulta paginada usada pela listagem principal. Os filtros, a ordenação, a
 * paginação e o resumo são calculados no servidor; apenas a página solicitada
 * (10, 20 ou 50 registros) é devolvida ao navegador.
 *
 * @param {Object} consulta {busca, status, operadora, uf, ordenarPor, direcao, pagina, tamanhoPagina}
 * @returns {{ok: boolean, data?: {registros: Object[], paginacao: Object, resumo: Object}, error?: Object}}
 */
function consultarErbs(consulta) {
  return runSafely_(function () {
    return withLock_(function () {
      var input = consulta && typeof consulta === 'object' && !Array.isArray(consulta) ? consulta : {};
      var sheet = getDatabaseSheet_();
      var records = readAllErbs_(sheet);

      var pageSize = parseInt(input.tamanhoPagina, 10);
      if (ERB_QUERY_PAGE_SIZES_.indexOf(pageSize) === -1) {
        pageSize = ERB_QUERY_PAGE_SIZES_[0];
      }
      var page = parseInt(input.pagina, 10);
      if (!isFinite(page) || page < 1) {
        page = 1;
      }
      var sortKey = toText_(input.ordenarPor).trim();
      if (ERB_QUERY_SORT_KEYS_.indexOf(sortKey) === -1) {
        sortKey = 'atualizadoEm';
      }
      var direction = toText_(input.direcao).trim().toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

      var filters = {
        busca: toText_(input.busca),
        status: toText_(input.status).trim(),
        operadora: toText_(input.operadora).trim(),
        uf: toText_(input.uf).trim().toUpperCase()
      };

      var resumo = summarizeErbs_(records);
      var filtered = filterErbs_(records, filters);
      var sorted = sortErbs_(filtered, sortKey, direction);
      var totalItens = sorted.length;
      var totalPaginas = Math.max(1, Math.ceil(totalItens / pageSize));
      if (page > totalPaginas) {
        page = totalPaginas;
      }
      var start = (page - 1) * pageSize;
      var pageRecords = sorted.slice(start, start + pageSize);

      return {
        registros: pageRecords,
        paginacao: {
          pagina: page,
          tamanhoPagina: pageSize,
          totalItens: totalItens,
          totalPaginas: totalPaginas
        },
        resumo: resumo
      };
    });
  });
}

/**
 * Obtém uma ERB pelo código.
 * @param {string} id Código da ERB (ex.: "ERB-0001").
 */
function obterErb(id) {
  return runSafely_(function () {
    return withLock_(function () {
      var sheet = getDatabaseSheet_();
      var erbId = requireId_(id);
      var rowIndex = findRowIndex_(sheet, erbId);
      if (rowIndex === -1) {
        throw new AppError_('NOT_FOUND', 'ERB não encontrada. Ela pode ter sido excluída por outro usuário.');
      }
      return rowToRecord_(sheet.getRange(rowIndex, 1, 1, ERB_HEADERS_.length).getValues()[0]);
    });
  });
}

/**
 * Cadastra uma nova ERB.
 * @param {Object} dados Campos da ERB.
 */
function criarErb(dados) {
  return runSafely_(function () {
    return withLock_(function () {
      var sheet = getDatabaseSheet_();
      var options = readConfigOptions_(getConfigSheet_());
      var normalized = validateErbInput_(dados, options);
      var now = new Date().toISOString();
      var record = {
        id: nextErbId_(sheet),
        siteId: normalized.siteId,
        endId: normalized.endId,
        operadora: normalized.operadora,
        tecnologia: normalized.tecnologia,
        status: normalized.status,
        detentora: normalized.detentora,
        idDetentora: normalized.idDetentora,
        logradouro: normalized.logradouro,
        numero: normalized.numero,
        cidade: normalized.cidade,
        uf: normalized.uf,
        cep: normalized.cep,
        latitude: normalized.latitude,
        longitude: normalized.longitude,
        tipoEstrutura: normalized.tipoEstrutura,
        altura: normalized.altura,
        bandas: normalized.bandas,
        dataAtivacao: normalized.dataAtivacao,
        observacoes: normalized.observacoes,
        criadoEm: now,
        atualizadoEm: now
      };

      var targetRow = Math.max(sheet.getLastRow() + 1, 2);
      ensureRowCapacity_(sheet, targetRow);
      sheet.getRange(targetRow, 1, 1, ERB_HEADERS_.length).setValues([recordToRow_(record)]);
      return record;
    });
  });
}

/**
 * Atualiza uma ERB existente.
 * @param {string} id Código da ERB.
 * @param {Object} dados Campos atualizados.
 */
function atualizarErb(id, dados) {
  return runSafely_(function () {
    return withLock_(function () {
      var sheet = getDatabaseSheet_();
      var erbId = requireId_(id);
      var rowIndex = findRowIndex_(sheet, erbId);
      if (rowIndex === -1) {
        throw new AppError_('NOT_FOUND', 'ERB não encontrada. Ela pode ter sido excluída por outro usuário.');
      }

      var options = readConfigOptions_(getConfigSheet_());
      var normalized = validateErbInput_(dados, options);
      var existing = rowToRecord_(sheet.getRange(rowIndex, 1, 1, ERB_HEADERS_.length).getValues()[0]);
      var now = new Date().toISOString();
      var record = {
        id: erbId,
        siteId: normalized.siteId,
        endId: normalized.endId,
        operadora: normalized.operadora,
        tecnologia: normalized.tecnologia,
        status: normalized.status,
        detentora: normalized.detentora,
        idDetentora: normalized.idDetentora,
        logradouro: normalized.logradouro,
        numero: normalized.numero,
        cidade: normalized.cidade,
        uf: normalized.uf,
        cep: normalized.cep,
        latitude: normalized.latitude,
        longitude: normalized.longitude,
        tipoEstrutura: normalized.tipoEstrutura,
        altura: normalized.altura,
        bandas: normalized.bandas,
        dataAtivacao: normalized.dataAtivacao,
        observacoes: normalized.observacoes,
        criadoEm: existing.criadoEm || now,
        atualizadoEm: now
      };

      sheet.getRange(rowIndex, 1, 1, ERB_HEADERS_.length).setValues([recordToRow_(record)]);
      return record;
    });
  });
}

/**
 * Exclui uma ERB pelo código.
 * @param {string} id Código da ERB.
 */
function excluirErb(id) {
  return runSafely_(function () {
    return withLock_(function () {
      var sheet = getDatabaseSheet_();
      var erbId = requireId_(id);
      var rowIndex = findRowIndex_(sheet, erbId);
      if (rowIndex === -1) {
        throw new AppError_('NOT_FOUND', 'ERB não encontrada. Ela pode ter sido excluída por outro usuário.');
      }
      sheet.deleteRow(rowIndex);
      return { id: erbId };
    });
  });
}

/**
 * Importa um lote de ERBs (usado pelo upload em massa).
 * Cada item deve ter o formato { linha: number, dados: Object }. Linhas válidas
 * são gravadas em bloco; linhas inválidas são devolvidas em "erros" com o
 * número da linha e os erros por campo, sem interromper o lote.
 *
 * @param {Array<{linha: number, dados: Object}>} itens Lote com até 50 linhas.
 * @returns {{ok: boolean, data?: {registros: Object[], erros: Object[]}, error?: Object}}
 */
function importarErbs(itens) {
  return runSafely_(function () {
    return withLock_(function () {
      if (!Array.isArray(itens)) {
        throw new AppError_('VALIDATION_ERROR', 'Lote de importação inválido.', {
          _form: 'Lote de importação inválido.'
        });
      }
      if (itens.length > ERB_IMPORT_BATCH_LIMIT_) {
        throw new AppError_(
          'VALIDATION_ERROR',
          'O lote excede o limite de ' + ERB_IMPORT_BATCH_LIMIT_ + ' linhas.',
          { _form: 'Lote muito grande.' }
        );
      }
      if (itens.length === 0) {
        return { registros: [], erros: [] };
      }

      var sheet = getDatabaseSheet_();
      var options = readConfigOptions_(getConfigSheet_());
      var now = new Date().toISOString();
      var validItems = [];
      var errors = [];

      for (var i = 0; i < itens.length; i++) {
        var item = itens[i] || {};
        var line = parseInt(item.linha, 10);
        if (!isFinite(line) || line < 1) {
          line = i + 2;
        }
        var payload = item.dados;
        var rawSiteId = payload && typeof payload === 'object' ? toText_(payload.siteId).trim() : '';
        var rawEndId = payload && typeof payload === 'object' ? toText_(payload.endId).trim() : '';

        try {
          validItems.push({ linha: line, normalized: validateErbInput_(payload, options) });
        } catch (err) {
          if (!err || !err.isAppError) {
            throw err;
          }
          errors.push({
            linha: line,
            siteId: rawSiteId,
            endId: rawEndId,
            mensagem: err.message,
            campos: err.fields || null
          });
        }
      }

      var records = [];
      if (validItems.length > 0) {
        var ids = reserveErbIds_(sheet, validItems.length);
        for (var v = 0; v < validItems.length; v++) {
          var normalized = validItems[v].normalized;
          records.push({
            id: ids[v],
            siteId: normalized.siteId,
            endId: normalized.endId,
            operadora: normalized.operadora,
            tecnologia: normalized.tecnologia,
            status: normalized.status,
            detentora: normalized.detentora,
            idDetentora: normalized.idDetentora,
            logradouro: normalized.logradouro,
            numero: normalized.numero,
            cidade: normalized.cidade,
            uf: normalized.uf,
            cep: normalized.cep,
            latitude: normalized.latitude,
            longitude: normalized.longitude,
            tipoEstrutura: normalized.tipoEstrutura,
            altura: normalized.altura,
            bandas: normalized.bandas,
            dataAtivacao: normalized.dataAtivacao,
            observacoes: normalized.observacoes,
            criadoEm: now,
            atualizadoEm: now
          });
        }

        var targetRow = Math.max(sheet.getLastRow() + 1, 2);
        ensureRowCapacity_(sheet, targetRow + records.length - 1);
        var rows = records.map(function (record) { return recordToRow_(record); });
        sheet.getRange(targetRow, 1, rows.length, ERB_HEADERS_.length).setValues(rows);
      }

      return { registros: records, erros: errors };
    });
  });
}

/**
 * Lista os comentários de uma ERB, do mais recente para o mais antigo.
 * @param {string} erbId Código interno da ERB (ex.: "ERB-0001").
 * @returns {{ok: boolean, data?: Object[], error?: Object}}
 */
function listarComentarios(erbId) {
  return runSafely_(function () {
    return withLock_(function () {
      var id = requireId_(erbId);
      var dbSheet = getDatabaseSheet_();
      if (findRowIndex_(dbSheet, id) === -1) {
        throw new AppError_('NOT_FOUND', 'ERB não encontrada. Ela pode ter sido excluída por outro usuário.');
      }
      var sheet = getCommentsSheet_();
      return readCommentsByErb_(sheet, id);
    });
  });
}

/**
 * Adiciona um comentário a uma ERB existente.
 * @param {string} erbId Código interno da ERB.
 * @param {string} texto Texto do comentário (até 1000 caracteres).
 * @returns {{ok: boolean, data?: Object, error?: Object}}
 */
function adicionarComentario(erbId, texto) {
  return runSafely_(function () {
    return withLock_(function () {
      var id = requireId_(erbId);
      var dbSheet = getDatabaseSheet_();
      if (findRowIndex_(dbSheet, id) === -1) {
        throw new AppError_('NOT_FOUND', 'ERB não encontrada. Ela pode ter sido excluída por outro usuário.');
      }
      var content = normalizeCommentText_(texto);
      var sheet = getCommentsSheet_();
      var comment = {
        id: reserveCommentId_(sheet),
        erbId: id,
        autor: getCurrentUserEmail_(),
        texto: content,
        criadoEm: new Date().toISOString()
      };
      appendCommentRow_(sheet, [
        toSheetText_(comment.id),
        toSheetText_(comment.erbId),
        toSheetText_(comment.autor),
        toSheetText_(comment.texto),
        toSheetText_(comment.criadoEm)
      ]);
      return comment;
    });
  });
}

/**
 * Retorna as listas configuráveis (operadoras, tecnologias e status).
 * @returns {{ok: boolean, data?: {operadora: string[], tecnologia: string[], status: string[]}}}
 */
function obterConfiguracoes() {
  return runSafely_(function () {
    return withLock_(function () {
      return attachConfigUsage_(readConfigOptions_(getConfigSheet_()));
    });
  });
}

/**
 * Adiciona uma opção a uma das listas configuráveis.
 * @param {string} tipo "operadora", "tecnologia" ou "status".
 * @param {string} valor Nome da nova opção.
 */
function adicionarOpcao(tipo, valor) {
  return runSafely_(function () {
    return withLock_(function () {
      var configType = requireConfigType_(tipo);
      var option = normalizeOptionValue_(valor);
      var sheet = getConfigSheet_();
      var options = readConfigOptions_(sheet);
      ensureOptionNotDuplicate_(options[configType], option, configType);

      appendConfigRows_(sheet, [[configType, toSheetText_(option), new Date().toISOString()]]);
      var updated = readConfigOptions_(sheet);
      refreshErbSheetForConfig_(configType, updated);
      return attachConfigUsage_(updated);
    });
  });
}

/**
 * Remove uma opção de uma das listas configuráveis. Não permite remover a
 * última opção da lista nem uma opção utilizada por alguma ERB.
 * @param {string} tipo "operadora", "tecnologia" ou "status".
 * @param {string} valor Nome da opção.
 */
function removerOpcao(tipo, valor) {
  return runSafely_(function () {
    return withLock_(function () {
      var configType = requireConfigType_(tipo);
      var option = normalizeOptionValue_(valor);
      var sheet = getConfigSheet_();
      var options = readConfigOptions_(sheet);

      if (options[configType].length <= 1) {
        throw new AppError_(
          'LAST_OPTION',
          'Mantenha pelo menos uma opção cadastrada em ' + ERB_CONFIG_LABELS_[configType] + '.'
        );
      }

      var rowIndex = findConfigRowIndex_(sheet, configType, option);
      if (rowIndex === -1) {
        throw new AppError_(
          'NOT_FOUND',
          'A opção "' + option + '" não foi encontrada em ' + ERB_CONFIG_LABELS_[configType] + '.'
        );
      }

      var storedValue = fromSheetText_(sheet.getRange(rowIndex, 2).getValues()[0][0]);
      var usageCount = countErbsUsingOption_(configType, storedValue);
      if (usageCount > 0) {
        throw new AppError_(
          'OPTION_IN_USE',
          'Não é possível remover "' + storedValue + '": ' +
            usageCount + (usageCount === 1 ? ' ERB utiliza' : ' ERBs utilizam') + ' esta opção.',
          { valor: 'Em uso por ' + usageCount + (usageCount === 1 ? ' ERB.' : ' ERBs.') }
        );
      }

      sheet.deleteRow(rowIndex);
      var updated = readConfigOptions_(sheet);
      refreshErbSheetForConfig_(configType, updated);
      return attachConfigUsage_(updated);
    });
  });
}

/* ========================================================================== */
/* Infraestrutura de execução, erros e bloqueio                               */
/* ========================================================================== */

function AppError_(code, message, fields) {
  this.name = 'AppError';
  this.code = code;
  this.message = message;
  this.fields = fields || null;
  this.isAppError = true;
}
AppError_.prototype = Object.create(Error.prototype);
AppError_.prototype.constructor = AppError_;

function runSafely_(fn) {
  try {
    return { ok: true, data: fn() };
  } catch (err) {
    if (err && err.isAppError) {
      return {
        ok: false,
        error: {
          code: err.code,
          message: err.message,
          fields: err.fields || null
        }
      };
    }
    console.error('Erro inesperado em Gestão de ERBs: ' + (err && err.stack ? err.stack : err));
    return {
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Não foi possível concluir a operação. Tente novamente em instantes.',
        fields: null
      }
    };
  }
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(ERB_LOCK_TIMEOUT_MS_)) {
    throw new AppError_('BUSY', 'O sistema está ocupado processando outra operação. Tente novamente em instantes.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/* ========================================================================== */
/* Acesso à planilha                                                          */
/* ========================================================================== */

function getSpreadsheet_() {
  var properties = PropertiesService.getScriptProperties();

  var configuredId = String(properties.getProperty('SPREADSHEET_ID') || '').trim();
  if (configuredId) {
    try {
      return SpreadsheetApp.openById(configuredId);
    } catch (err) {
      throw new AppError_(
        'DATABASE_UNAVAILABLE',
        'Não foi possível abrir a planilha definida em SPREADSHEET_ID. Confira o ID e as permissões de acesso.'
      );
    }
  }

  var active = null;
  try {
    active = SpreadsheetApp.getActiveSpreadsheet();
  } catch (err) {
    active = null;
  }
  if (active) {
    return active;
  }

  var storedId = String(properties.getProperty(ERB_STORAGE_KEY_) || '').trim();
  if (storedId) {
    try {
      return SpreadsheetApp.openById(storedId);
    } catch (err) {
      properties.deleteProperty(ERB_STORAGE_KEY_);
    }
  }

  try {
    var created = SpreadsheetApp.create(ERB_SPREADSHEET_NAME_);
    var sheets = created.getSheets();
    if (sheets.length > 0) {
      sheets[0].setName(ERB_SHEET_NAME_);
    } else {
      created.insertSheet(ERB_SHEET_NAME_);
    }
    properties.setProperty(ERB_STORAGE_KEY_, created.getId());
    return created;
  } catch (err) {
    console.error('Falha ao criar planilha de dados: ' + (err && err.stack ? err.stack : err));
    throw new AppError_(
      'DATABASE_UNAVAILABLE',
      'Não foi possível acessar a planilha de dados. Verifique as permissões do script e tente novamente.'
    );
  }
}

function getDatabaseSheet_() {
  var spreadsheet = getSpreadsheet_();
  var sheet = spreadsheet.getSheetByName(ERB_SHEET_NAME_);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(ERB_SHEET_NAME_);
  }

  var lastRow = sheet.getLastRow();
  var lastColumn = sheet.getLastColumn();
  var currentHeaders = lastColumn > 0
    ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (value) { return String(value || '').trim(); })
    : [];
  var hasAnyHeader = currentHeaders.some(function (value) { return value !== ''; });

  if (!hasAnyHeader && lastRow === 0) {
    initializeSheet_(sheet);
    return sheet;
  }

  if (headersMatch_(currentHeaders)) {
    return sheet;
  }

  if (headersMatchPrevious_(currentHeaders)) {
    migrateSheetToCurrent_(sheet, false);
    return sheet;
  }

  if (headersMatchLegacy_(currentHeaders)) {
    migrateSheetToCurrent_(sheet, true);
    return sheet;
  }

  if (lastRow <= 1) {
    // Aba vazia (ou apenas com cabeçalho desconhecido): pode ser reinicializada.
    initializeSheet_(sheet);
    return sheet;
  }

  throw new AppError_(
    'CONFIG_ERROR',
    'A aba "' + ERB_SHEET_NAME_ + '" da planilha possui colunas diferentes do esperado. ' +
      'Restaure o cabeçalho original ou defina outra planilha na propriedade SPREADSHEET_ID.'
  );
}

/* ========================================================================== */
/* Planilha de configurações (operadoras, tecnologias e status)               */
/* ========================================================================== */

function getConfigSheet_() {
  var spreadsheet = getSpreadsheet_();
  var sheet = spreadsheet.getSheetByName(ERB_CONFIG_SHEET_NAME_);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(ERB_CONFIG_SHEET_NAME_);
    initializeConfigSheet_(sheet);
    return sheet;
  }

  var lastRow = sheet.getLastRow();
  var lastColumn = sheet.getLastColumn();
  var currentHeaders = lastColumn > 0
    ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (value) { return String(value || '').trim(); })
    : [];
  var hasAnyHeader = currentHeaders.some(function (value) { return value !== ''; });

  if (!hasAnyHeader && lastRow === 0) {
    initializeConfigSheet_(sheet);
    return sheet;
  }

  if (!headersMatchList_(currentHeaders, ERB_CONFIG_HEADERS_)) {
    if (lastRow <= 1) {
      initializeConfigSheet_(sheet);
      return sheet;
    }
    throw new AppError_(
      'CONFIG_ERROR',
      'A aba "' + ERB_CONFIG_SHEET_NAME_ + '" da planilha possui colunas diferentes do esperado.'
    );
  }

  // Auto-recuperação: se uma das listas ficou vazia (edição manual na planilha),
  // repõe os valores padrão apenas daquela lista.
  var options = readConfigOptions_(sheet);
  var missingRows = [];
  var now = new Date().toISOString();
  for (var i = 0; i < ERB_CONFIG_TYPES_.length; i++) {
    var type = ERB_CONFIG_TYPES_[i];
    if (options[type].length === 0) {
      var defaults = ERB_DEFAULT_OPTIONS_[type];
      for (var j = 0; j < defaults.length; j++) {
        missingRows.push([type, toSheetText_(defaults[j]), now]);
      }
    }
  }
  if (missingRows.length > 0) {
    appendConfigRows_(sheet, missingRows);
  }

  return sheet;
}

function initializeConfigSheet_(sheet) {
  var maxRows = Math.max(sheet.getMaxRows(), 2);

  if (sheet.getLastColumn() > 0) {
    sheet.getRange(1, 1, 1, sheet.getLastColumn()).clearContent();
  }

  sheet.getRange(1, 1, 1, ERB_CONFIG_HEADERS_.length)
    .setValues([ERB_CONFIG_HEADERS_])
    .setBackground('#161616')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontFamily('IBM Plex Sans')
    .setFontSize(10)
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 36);
  sheet.setFrozenRows(1);

  for (var w = 0; w < ERB_CONFIG_WIDTHS_.length; w++) {
    sheet.setColumnWidth(w + 1, ERB_CONFIG_WIDTHS_[w]);
  }
  for (var col = 1; col <= ERB_CONFIG_HEADERS_.length; col++) {
    sheet.getRange(2, col, maxRows - 1, 1).setNumberFormat('@');
  }

  var now = new Date().toISOString();
  var rows = [];
  for (var i = 0; i < ERB_CONFIG_TYPES_.length; i++) {
    var type = ERB_CONFIG_TYPES_[i];
    var defaults = ERB_DEFAULT_OPTIONS_[type];
    for (var j = 0; j < defaults.length; j++) {
      rows.push([type, toSheetText_(defaults[j]), now]);
    }
  }
  appendConfigRows_(sheet, rows);
}

function appendConfigRows_(sheet, rows) {
  if (rows.length === 0) {
    return;
  }
  var startRow = Math.max(sheet.getLastRow() + 1, 2);
  ensureConfigRowCapacity_(sheet, startRow + rows.length - 1);
  sheet.getRange(startRow, 1, rows.length, ERB_CONFIG_HEADERS_.length).setValues(rows);
}

function ensureConfigRowCapacity_(sheet, requiredRow) {
  var maxRows = sheet.getMaxRows();
  if (requiredRow <= maxRows) {
    return;
  }
  var extraRows = Math.max(requiredRow - maxRows, 50);
  sheet.insertRowsAfter(maxRows, extraRows);
  for (var col = 1; col <= ERB_CONFIG_HEADERS_.length; col++) {
    sheet.getRange(maxRows + 1, col, extraRows, 1).setNumberFormat('@');
  }
}

function readConfigOptions_(sheet) {
  var result = { operadora: [], tecnologia: [], status: [] };
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return result;
  }
  var rows = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
  for (var i = 0; i < rows.length; i++) {
    var type = toText_(rows[i][0]).trim();
    if (!result[type]) {
      continue;
    }
    var value = fromSheetText_(rows[i][1]).replace(/\s+/g, ' ').trim();
    if (value !== '') {
      result[type].push(value);
    }
  }
  return result;
}

/**
 * Anexa as listas configuráveis e a contagem de uso por opção (calculada sobre
 * todas as ERBs) na resposta das APIs de configuração.
 */
function attachConfigUsage_(options) {
  var records = readAllErbs_(getDatabaseSheet_());
  var usage = { operadora: {}, tecnologia: {}, status: {} };
  for (var i = 0; i < ERB_CONFIG_TYPES_.length; i++) {
    var type = ERB_CONFIG_TYPES_[i];
    for (var j = 0; j < records.length; j++) {
      var value = records[j][type];
      usage[type][value] = (usage[type][value] || 0) + 1;
    }
  }
  return {
    operadora: options.operadora,
    tecnologia: options.tecnologia,
    status: options.status,
    uso: usage
  };
}

/* ========================================================================== */
/* Planilha de comentários das ERBs                                           */
/* ========================================================================== */

function getCommentsSheet_() {
  var spreadsheet = getSpreadsheet_();
  var sheet = spreadsheet.getSheetByName(ERB_COMMENT_SHEET_NAME_);

  if (!sheet) {
    sheet = spreadsheet.insertSheet(ERB_COMMENT_SHEET_NAME_);
    initializeCommentsSheet_(sheet);
    return sheet;
  }

  var lastRow = sheet.getLastRow();
  var lastColumn = sheet.getLastColumn();
  var currentHeaders = lastColumn > 0
    ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (value) { return String(value || '').trim(); })
    : [];
  var hasAnyHeader = currentHeaders.some(function (value) { return value !== ''; });

  if (!hasAnyHeader && lastRow === 0) {
    initializeCommentsSheet_(sheet);
    return sheet;
  }

  if (!headersMatchList_(currentHeaders, ERB_COMMENT_HEADERS_)) {
    if (lastRow <= 1) {
      initializeCommentsSheet_(sheet);
      return sheet;
    }
    throw new AppError_(
      'CONFIG_ERROR',
      'A aba "' + ERB_COMMENT_SHEET_NAME_ + '" da planilha possui colunas diferentes do esperado.'
    );
  }

  return sheet;
}

function initializeCommentsSheet_(sheet) {
  var maxRows = Math.max(sheet.getMaxRows(), 2);

  if (sheet.getLastColumn() > 0) {
    sheet.getRange(1, 1, 1, sheet.getLastColumn()).clearContent();
  }

  sheet.getRange(1, 1, 1, ERB_COMMENT_HEADERS_.length)
    .setValues([ERB_COMMENT_HEADERS_])
    .setBackground('#161616')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontFamily('IBM Plex Sans')
    .setFontSize(10)
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 36);
  sheet.setFrozenRows(1);

  for (var w = 0; w < ERB_COMMENT_WIDTHS_.length; w++) {
    sheet.setColumnWidth(w + 1, ERB_COMMENT_WIDTHS_[w]);
  }
  sheet.getRange(2, 1, maxRows - 1, ERB_COMMENT_HEADERS_.length).setNumberFormat('@');
}

function appendCommentRow_(sheet, rowValues) {
  var targetRow = Math.max(sheet.getLastRow() + 1, 2);
  var maxRows = sheet.getMaxRows();
  if (targetRow > maxRows) {
    var extraRows = Math.max(targetRow - maxRows, 50);
    sheet.insertRowsAfter(maxRows, extraRows);
    sheet.getRange(maxRows + 1, 1, extraRows, ERB_COMMENT_HEADERS_.length).setNumberFormat('@');
  }
  sheet.getRange(targetRow, 1, 1, ERB_COMMENT_HEADERS_.length).setValues([rowValues]);
}

function reserveCommentId_(sheet) {
  var lastRow = sheet.getLastRow();
  var maxExisting = 0;
  if (lastRow >= 2) {
    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      var match = /^COM-(\d+)$/.exec(toText_(ids[i][0]).trim());
      if (match) {
        maxExisting = Math.max(maxExisting, parseInt(match[1], 10));
      }
    }
  }

  var properties = PropertiesService.getScriptProperties();
  var lastIssued = parseInt(properties.getProperty(ERB_COMMENT_COUNTER_KEY_) || '0', 10);
  if (!isFinite(lastIssued) || lastIssued < 0) {
    lastIssued = 0;
  }
  var next = Math.max(maxExisting, lastIssued) + 1;
  properties.setProperty(ERB_COMMENT_COUNTER_KEY_, String(next));
  return 'COM-' + String(next).padStart(4, '0');
}

function normalizeCommentText_(value) {
  var text = toText_(value).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (text === '') {
    throw new AppError_('VALIDATION_ERROR', 'Escreva um comentário antes de enviar.', {
      texto: 'Informe um comentário.'
    });
  }
  if (text.length > ERB_COMMENT_MAX_LENGTH_) {
    throw new AppError_(
      'VALIDATION_ERROR',
      'O comentário deve ter no máximo ' + ERB_COMMENT_MAX_LENGTH_ + ' caracteres.',
      { texto: 'Use no máximo ' + ERB_COMMENT_MAX_LENGTH_ + ' caracteres.' }
    );
  }
  return text;
}

function rowToComment_(row) {
  return {
    id: fromSheetText_(row[0]),
    erbId: fromSheetText_(row[1]),
    autor: fromSheetText_(row[2]),
    texto: fromSheetText_(row[3]),
    criadoEm: toIsoText_(fromSheetText_(row[4]))
  };
}

function readCommentsByErb_(sheet, erbId) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return [];
  }
  var rows = sheet.getRange(2, 1, lastRow - 1, ERB_COMMENT_HEADERS_.length).getValues();
  var comments = [];
  for (var i = 0; i < rows.length; i++) {
    if (toText_(rows[i][0]) === '') {
      continue;
    }
    var comment = rowToComment_(rows[i]);
    if (comment.erbId === erbId) {
      comments.push(comment);
    }
  }
  comments.sort(function (a, b) {
    var byDate = b.criadoEm.localeCompare(a.criadoEm);
    if (byDate !== 0) {
      return byDate;
    }
    return b.id.localeCompare(a.id, 'pt-BR', { numeric: true });
  });
  return comments;
}

function getCurrentUserEmail_() {
  try {
    var user = Session.getActiveUser();
    if (user && typeof user.getEmail === 'function') {
      return toText_(user.getEmail()).trim();
    }
  } catch (err) {
    // Sem usuário ativo disponível: o comentário fica sem autor identificado.
  }
  return '';
}

function requireConfigType_(tipo) {
  var type = toText_(tipo).trim();
  if (ERB_CONFIG_TYPES_.indexOf(type) === -1) {
    throw new AppError_('VALIDATION_ERROR', 'Tipo de configuração inválido.', {
      tipo: 'Tipo de configuração inválido.'
    });
  }
  return type;
}

function normalizeOptionValue_(valor) {
  var value = toText_(valor).replace(/\s+/g, ' ').trim();
  if (value === '') {
    throw new AppError_('VALIDATION_ERROR', 'Informe um nome para a opção.', {
      valor: 'Informe um nome para a opção.'
    });
  }
  if (value.length > ERB_OPTION_MAX_LENGTH_) {
    throw new AppError_(
      'VALIDATION_ERROR',
      'Use no máximo ' + ERB_OPTION_MAX_LENGTH_ + ' caracteres.',
      { valor: 'Use no máximo ' + ERB_OPTION_MAX_LENGTH_ + ' caracteres.' }
    );
  }
  if (value.indexOf(',') !== -1) {
    throw new AppError_('VALIDATION_ERROR', 'Não utilize vírgulas no nome da opção.', {
      valor: 'Não utilize vírgulas.'
    });
  }
  return value;
}

function normalizeOptionKey_(value) {
  return toText_(value)
    .replace(/\s+/g, ' ')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function ensureOptionNotDuplicate_(options, option, configType) {
  var key = normalizeOptionKey_(option);
  for (var i = 0; i < options.length; i++) {
    if (normalizeOptionKey_(options[i]) === key) {
      throw new AppError_(
        'DUPLICATE_OPTION',
        'Já existe a opção "' + options[i] + '" em ' + ERB_CONFIG_LABELS_[configType] + '.',
        { valor: 'Já existe uma opção com esse nome.' }
      );
    }
  }
}

function findConfigRowIndex_(sheet, configType, option) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return -1;
  }
  var rows = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  var key = normalizeOptionKey_(option);
  for (var i = 0; i < rows.length; i++) {
    if (toText_(rows[i][0]).trim() === configType && normalizeOptionKey_(fromSheetText_(rows[i][1])) === key) {
      return i + 2;
    }
  }
  return -1;
}

function countErbsUsingOption_(configType, value) {
  var sheet = getDatabaseSheet_();
  var records = readAllErbs_(sheet);
  var count = 0;
  for (var i = 0; i < records.length; i++) {
    if (records[i][configType] === value) {
      count += 1;
    }
  }
  return count;
}

/**
 * Mantém as validações de lista (e as cores dos status) da aba ERBs alinhadas
 * com as listas configuradas. Abas legadas são ignoradas aqui e recebem as
 * validações novas durante a migração.
 */
function refreshErbSheetForConfig_(configType, options) {
  var erbSheet = getSpreadsheet_().getSheetByName(ERB_SHEET_NAME_);
  if (!erbSheet) {
    return;
  }
  var lastColumn = erbSheet.getLastColumn();
  var headers = lastColumn > 0
    ? erbSheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (value) { return String(value || '').trim(); })
    : [];
  if (!headersMatch_(headers)) {
    return;
  }

  var maxRows = Math.max(erbSheet.getMaxRows(), 2);
  var column = ERB_CONFIG_COLUMNS_[configType];
  addListValidation_(erbSheet, column, options[configType], maxRows);
  if (configType === 'status') {
    applyStatusFormatting_(erbSheet, maxRows, options.status);
  }
}

function headersMatch_(currentHeaders) {
  return headersMatchList_(currentHeaders, ERB_HEADERS_);
}

function headersMatchPrevious_(currentHeaders) {
  return headersMatchList_(currentHeaders, ERB_PREVIOUS_HEADERS_);
}

function headersMatchLegacy_(currentHeaders) {
  return headersMatchList_(currentHeaders, ERB_LEGACY_HEADERS_);
}

function headersMatchList_(currentHeaders, expectedHeaders) {
  if (currentHeaders.length < expectedHeaders.length) {
    return false;
  }
  for (var i = 0; i < expectedHeaders.length; i++) {
    if (currentHeaders[i] !== expectedHeaders[i]) {
      return false;
    }
  }
  // Colunas extras não são permitidas: evitariam a leitura correta da linha.
  for (var j = expectedHeaders.length; j < currentHeaders.length; j++) {
    if (currentHeaders[j] !== '') {
      return false;
    }
  }
  return true;
}

function initializeSheet_(sheet) {
  var maxRows = Math.max(sheet.getMaxRows(), 2);

  // Limpa eventual cabeçalho antigo antes de reescrever a estrutura.
  if (sheet.getLastColumn() > 0) {
    sheet.getRange(1, 1, 1, sheet.getLastColumn()).clearContent();
  }

  formatHeader_(sheet);
  sheet.setFrozenRows(1);
  applyTextFormats_(sheet, 2, maxRows - 1);
  applyColumnWidths_(sheet);
  applyListValidations_(sheet, maxRows);
  applyStatusFormatting_(sheet, maxRows);
}

/**
 * Migra abas de versões anteriores preservando os dados e acrescentando as
 * colunas que faltam, sem alterar os índices das colunas já existentes:
 * - fromLegacyNameSchema = true  → 19 colunas ("nome", sem endId): insere
 *   endId em C (as demais se deslocam) e depois detentora/idDetentora em G/H;
 * - fromLegacyNameSchema = false → 20 colunas (versão anterior): insere apenas
 *   detentora/idDetentora em G/H, antes de logradouro.
 * O resultado é sempre o cabeçalho atual de 22 colunas.
 */
function migrateSheetToCurrent_(sheet, fromLegacyNameSchema) {
  var maxRows = Math.max(sheet.getMaxRows(), 2);

  if (fromLegacyNameSchema) {
    sheet.insertColumnAfter(2); // endId em C; "nome" (B) passa a ser siteId
  }
  sheet.insertColumnsBefore(7, 2); // detentora/idDetentora em G/H; logradouro em diante desloca 2 colunas

  formatHeader_(sheet);
  sheet.setFrozenRows(1);
  applyTextFormats_(sheet, 2, maxRows - 1);
  applyColumnWidths_(sheet);
  applyListValidations_(sheet, maxRows);
  applyStatusFormatting_(sheet, maxRows);
}

function formatHeader_(sheet) {
  var width = ERB_HEADERS_.length;
  sheet.getRange(1, 1, 1, width)
    .setValues([ERB_HEADERS_])
    .setBackground('#161616')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontFamily('IBM Plex Sans')
    .setFontSize(10)
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 36);
}

function applyTextFormats_(sheet, startRow, numRows) {
  if (numRows <= 0) {
    return;
  }
  // Colunas de texto são formatadas como texto puro: preserva CEPs, códigos e
  // datas ISO. Latitude, longitude e altura permanecem numéricas.
  for (var t = 0; t < ERB_TEXT_COLUMNS_.length; t++) {
    sheet.getRange(startRow, ERB_TEXT_COLUMNS_[t], numRows, 1).setNumberFormat('@');
  }
}

function applyColumnWidths_(sheet) {
  for (var column = 0; column < ERB_COLUMN_WIDTHS_.length; column++) {
    sheet.setColumnWidth(column + 1, ERB_COLUMN_WIDTHS_[column]);
  }
}

function applyListValidations_(sheet, maxRows) {
  var configOptions = readConfigOptions_(getConfigSheet_());
  for (var i = 0; i < ERB_LIST_VALIDATIONS_.length; i++) {
    var validation = ERB_LIST_VALIDATIONS_[i];
    var options = validation.configType ? configOptions[validation.configType] : validation.options;
    addListValidation_(sheet, validation.column, options, maxRows);
  }
}

function applyStatusFormatting_(sheet, maxRows, statuses) {
  try {
    var list = statuses || readConfigOptions_(getConfigSheet_()).status;
    var statusRange = sheet.getRange(2, 6, maxRows - 1, 1);
    var rules = [];
    var fallbackIndex = 0;
    // O Google Sheets aceita no máximo 20 regras de formatação condicional.
    for (var i = 0; i < list.length && rules.length < 20; i++) {
      var status = list[i];
      var colors = ERB_STATUS_COLORS_[status];
      if (!colors) {
        colors = ERB_STATUS_FALLBACK_COLORS_[fallbackIndex % ERB_STATUS_FALLBACK_COLORS_.length];
        fallbackIndex += 1;
      }
      rules.push(
        SpreadsheetApp.newConditionalFormatRule()
          .whenTextEqualTo(status)
          .setBackground(colors.background)
          .setFontColor(colors.font)
          .setRanges([statusRange])
          .build()
      );
    }
    if (rules.length > 0) {
      sheet.setConditionalFormatRules(rules);
    }
  } catch (err) {
    // Formatação condicional é apenas um recurso visual da planilha.
    console.warn('Não foi possível aplicar formatação condicional: ' + err);
  }
}

function addListValidation_(sheet, column, options, maxRows) {
  try {
    var rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(options, true)
      .setAllowInvalid(false)
      .build();
    sheet.getRange(2, column, maxRows - 1, 1).setDataValidation(rule);
  } catch (err) {
    console.warn('Não foi possível aplicar validação na coluna ' + column + ': ' + err);
  }
}

/**
 * Amplia a aba quando o limite de linhas da planilha é atingido, preservando o
 * formato de texto das novas linhas.
 */
function ensureRowCapacity_(sheet, requiredRow) {
  var maxRows = sheet.getMaxRows();
  if (requiredRow <= maxRows) {
    return;
  }
  var extraRows = Math.max(requiredRow - maxRows, 100);
  sheet.insertRowsAfter(maxRows, extraRows);
  applyTextFormats_(sheet, maxRows + 1, extraRows);
}

/* ========================================================================== */
/* Leitura / escrita de registros                                             */
/* ========================================================================== */

function readAllErbs_(sheet) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return [];
  }
  var values = sheet.getRange(2, 1, lastRow - 1, ERB_HEADERS_.length).getValues();
  var records = [];
  for (var i = 0; i < values.length; i++) {
    if (toText_(values[i][0]) === '') {
      continue;
    }
    records.push(rowToRecord_(values[i]));
  }
  records.sort(function (a, b) {
    return a.id.localeCompare(b.id, 'pt-BR', { numeric: true });
  });
  return records;
}

function summarizeErbs_(records) {
  var total = records.length;
  var ativas = 0;
  var emManutencao = 0;
  var inativas = 0;
  var planejadas = 0;
  for (var i = 0; i < total; i++) {
    switch (records[i].status) {
      case 'Ativa':
        ativas += 1;
        break;
      case 'Em manutenção':
        emManutencao += 1;
        break;
      case 'Inativa':
        inativas += 1;
        break;
      case 'Planejada':
        planejadas += 1;
        break;
      default:
        break;
    }
  }
  return {
    total: total,
    ativas: ativas,
    emManutencao: emManutencao,
    inativas: inativas,
    planejadas: planejadas,
    percentualAtivas: total === 0 ? 0 : Math.round((ativas / total) * 100),
    percentualManutencao: total === 0 ? 0 : Math.round((emManutencao / total) * 100)
  };
}

function normalizeSearchText_(value) {
  return toText_(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function filterErbs_(records, filters) {
  var terms = normalizeSearchText_(filters.busca).split(/\s+/).filter(function (term) { return term !== ''; });
  var result = [];
  for (var i = 0; i < records.length; i++) {
    var record = records[i];
    if (filters.status && record.status !== filters.status) {
      continue;
    }
    if (filters.operadora && record.operadora !== filters.operadora) {
      continue;
    }
    if (filters.uf && record.uf !== filters.uf) {
      continue;
    }
    if (terms.length > 0) {
      var searchable = normalizeSearchText_([
        record.id,
        record.siteId,
        record.endId,
        record.operadora,
        record.tecnologia,
        record.status,
        record.detentora,
        record.idDetentora,
        record.logradouro,
        record.numero,
        record.cidade,
        record.uf,
        record.cep,
        record.bandas,
        record.tipoEstrutura
      ].join(' '));
      var matchesAll = true;
      for (var t = 0; t < terms.length; t++) {
        if (searchable.indexOf(terms[t]) === -1) {
          matchesAll = false;
          break;
        }
      }
      if (!matchesAll) {
        continue;
      }
    }
    result.push(record);
  }
  return result;
}

function sortErbs_(records, key, direction) {
  var factor = direction === 'ASC' ? 1 : -1;
  var statusOrder = { 'Ativa': 0, 'Em manutenção': 1, 'Planejada': 2, 'Inativa': 3 };
  function compareText(a, b) {
    return toText_(a).localeCompare(toText_(b), 'pt-BR', {
      sensitivity: 'base',
      numeric: true
    });
  }
  function compare(a, b) {
    var primary;
    if (key === 'status') {
      var orderA = statusOrder[a.status];
      var orderB = statusOrder[b.status];
      if (orderA !== undefined && orderB !== undefined) {
        primary = orderA - orderB;
      } else if (orderA !== undefined) {
        primary = -1;
      } else if (orderB !== undefined) {
        primary = 1;
      } else {
        primary = compareText(a.status, b.status);
      }
    } else {
      primary = compareText(a[key], b[key]);
    }
    primary *= factor;
    if (primary !== 0) {
      return primary;
    }
    return compareText(a.id, b.id);
  }
  return records.slice().sort(compare);
}

function rowToRecord_(row) {
  return {
    id: toText_(row[0]),
    siteId: fromSheetText_(row[1]),
    endId: fromSheetText_(row[2]),
    operadora: fromSheetText_(row[3]),
    tecnologia: fromSheetText_(row[4]),
    status: fromSheetText_(row[5]),
    detentora: fromSheetText_(row[6]),
    idDetentora: fromSheetText_(row[7]),
    logradouro: fromSheetText_(row[8]),
    numero: fromSheetText_(row[9]),
    cidade: fromSheetText_(row[10]),
    uf: fromSheetText_(row[11]),
    cep: fromSheetText_(row[12]),
    latitude: toNumberOrNull_(row[13]),
    longitude: toNumberOrNull_(row[14]),
    tipoEstrutura: fromSheetText_(row[15]),
    altura: toNumberOrNull_(row[16]),
    bandas: fromSheetText_(row[17]),
    dataAtivacao: toDateOnlyText_(row[18]),
    observacoes: fromSheetText_(row[19]),
    criadoEm: toIsoText_(row[20]),
    atualizadoEm: toIsoText_(row[21])
  };
}

function recordToRow_(record) {
  return [
    record.id,
    toSheetText_(record.siteId),
    toSheetText_(record.endId),
    toSheetText_(record.operadora),
    toSheetText_(record.tecnologia),
    toSheetText_(record.status),
    toSheetText_(record.detentora),
    toSheetText_(record.idDetentora),
    toSheetText_(record.logradouro),
    toSheetText_(record.numero),
    toSheetText_(record.cidade),
    toSheetText_(record.uf),
    toSheetText_(record.cep),
    record.latitude,
    record.longitude,
    toSheetText_(record.tipoEstrutura),
    record.altura === null ? '' : record.altura,
    toSheetText_(record.bandas),
    toSheetText_(record.dataAtivacao),
    toSheetText_(record.observacoes),
    record.criadoEm,
    record.atualizadoEm
  ];
}

function findRowIndex_(sheet, id) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return -1;
  }
  var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (toText_(ids[i][0]).trim() === id) {
      return i + 2;
    }
  }
  return -1;
}

function nextErbId_(sheet) {
  return reserveErbIds_(sheet, 1)[0];
}

/**
 * Reserva uma sequência de códigos internos (ERB-0001, ERB-0002, ...) e grava
 * o contador uma única vez. Usado tanto no cadastro individual quanto na
 * importação em lote.
 */
function reserveErbIds_(sheet, count) {
  if (count <= 0) {
    return [];
  }
  var lastRow = sheet.getLastRow();
  var maxExisting = 0;
  if (lastRow >= 2) {
    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      var match = /^ERB-(\d+)$/.exec(toText_(ids[i][0]).trim());
      if (match) {
        maxExisting = Math.max(maxExisting, parseInt(match[1], 10));
      }
    }
  }

  var properties = PropertiesService.getScriptProperties();
  var lastIssued = parseInt(properties.getProperty(ERB_COUNTER_KEY_) || '0', 10);
  if (!isFinite(lastIssued) || lastIssued < 0) {
    lastIssued = 0;
  }
  var start = Math.max(maxExisting, lastIssued) + 1;
  var reserved = [];
  for (var n = 0; n < count; n++) {
    reserved.push('ERB-' + String(start + n).padStart(4, '0'));
  }
  properties.setProperty(ERB_COUNTER_KEY_, String(start + count - 1));
  return reserved;
}

/* ========================================================================== */
/* Conversão e proteção de valores                                            */
/* ========================================================================== */

function toText_(value) {
  return value === null || value === undefined ? '' : String(value);
}

/**
 * Neutraliza conteúdo que o Google Sheets poderia interpretar como fórmula
 * (CSV/Formula Injection). O apóstrofo inicial é removido na leitura.
 */
function toSheetText_(value) {
  var text = toText_(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    return "'" + text;
  }
  return text;
}

function fromSheetText_(value) {
  var text = toText_(value);
  if (/^'[=+\-@\t\r]/.test(text)) {
    return text.slice(1);
  }
  return text;
}

function toNumberOrNull_(value) {
  if (value === '' || value === null || value === undefined) {
    return null;
  }
  var number = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return isFinite(number) ? number : null;
}

function toIsoText_(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return toText_(value);
}

function toDateOnlyText_(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return toText_(value);
}

/* ========================================================================== */
/* Validação e normalização dos dados                                         */
/* ========================================================================== */

function requireId_(id) {
  var text = toText_(id).trim();
  if (!text) {
    throw new AppError_('VALIDATION_ERROR', 'Informe o código da ERB.', { id: 'Informe o código da ERB.' });
  }
  if (text.length > 40) {
    throw new AppError_('VALIDATION_ERROR', 'Código de ERB inválido.', { id: 'Código de ERB inválido.' });
  }
  return text;
}

function validateErbInput_(input, options) {
  options = options || ERB_DEFAULT_OPTIONS_;
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new AppError_('VALIDATION_ERROR', 'Dados da ERB inválidos.', { _form: 'Dados da ERB inválidos.' });
  }

  var errors = {};
  var data = {};

  function addError(field, message) {
    if (!errors[field]) {
      errors[field] = message;
    }
  }

  function readText(field, label, options) {
    options = options || {};
    var raw = toText_(input[field]);
    var value;
    if (options.multiline) {
      value = raw.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    } else {
      value = raw.replace(/\s+/g, ' ').trim();
    }
    if (options.required && value === '') {
      addError(field, label + ' é obrigatório.');
    } else if (value.length > (options.max || 255)) {
      addError(field, label + ' deve ter no máximo ' + (options.max || 255) + ' caracteres.');
    }
    return value;
  }

  function readEnum(field, label, allowed, required) {
    var value = toText_(input[field]).trim();
    if (required && value === '') {
      addError(field, label + ' é obrigatório.');
      return '';
    }
    if (value !== '' && allowed.indexOf(value) === -1) {
      addError(field, 'Selecione uma opção válida para ' + label.toLowerCase() + '.');
      return '';
    }
    return value;
  }

  data.siteId = readText('siteId', 'Site ID', { required: true, max: 100 });
  data.endId = readText('endId', 'End ID', { required: true, max: 100 });
  data.operadora = readEnum('operadora', 'Operadora', options.operadora, true);
  data.tecnologia = readEnum('tecnologia', 'Tecnologia', options.tecnologia, true);
  data.status = readEnum('status', 'Status', options.status, true);
  data.detentora = readText('detentora', 'Detentora', { required: false, max: 100 });
  data.idDetentora = readText('idDetentora', 'ID Detentora', { required: false, max: 60 });
  data.logradouro = readText('logradouro', 'Logradouro', { required: true, max: 150 });
  data.numero = readText('numero', 'Número', { required: false, max: 20 });
  data.cidade = readText('cidade', 'Cidade', { required: true, max: 80 });
  data.uf = readEnum('uf', 'UF', ERB_FIXED_OPTIONS_.uf, true).toUpperCase();
  data.tipoEstrutura = readEnum('tipoEstrutura', 'Tipo de estrutura', ERB_FIXED_OPTIONS_.tipoEstrutura, true);

  // CEP: opcional; quando informado, precisa ter 8 dígitos.
  var cepRaw = readText('cep', 'CEP', { required: false, max: 20 });
  if (cepRaw !== '') {
    var cepDigits = cepRaw.replace(/\D/g, '');
    if (cepDigits.length !== 8) {
      addError('cep', 'Informe um CEP válido com 8 dígitos.');
      data.cep = '';
    } else {
      data.cep = cepDigits.slice(0, 5) + '-' + cepDigits.slice(5);
    }
  } else {
    data.cep = '';
  }

  // Latitude
  var latitude = parseDecimal_(input.latitude);
  if (latitude === null) {
    addError('latitude', 'Latitude é obrigatória.');
    data.latitude = null;
  } else if (latitude < -90 || latitude > 90) {
    addError('latitude', 'A latitude deve estar entre -90 e 90.');
    data.latitude = null;
  } else {
    data.latitude = roundTo_(latitude, 6);
  }

  // Longitude
  var longitude = parseDecimal_(input.longitude);
  if (longitude === null) {
    addError('longitude', 'Longitude é obrigatória.');
    data.longitude = null;
  } else if (longitude < -180 || longitude > 180) {
    addError('longitude', 'A longitude deve estar entre -180 e 180.');
    data.longitude = null;
  } else {
    data.longitude = roundTo_(longitude, 6);
  }

  // Altura (opcional)
  var alturaRaw = toText_(input.altura).trim();
  if (alturaRaw === '') {
    data.altura = null;
  } else {
    var altura = parseDecimal_(alturaRaw);
    if (altura === null) {
      addError('altura', 'Informe uma altura válida em metros.');
      data.altura = null;
    } else if (altura <= 0 || altura > 300) {
      addError('altura', 'A altura deve ser maior que 0 e no máximo 300 metros.');
      data.altura = null;
    } else {
      data.altura = roundTo_(altura, 1);
    }
  }

  data.bandas = readText('bandas', 'Bandas', { required: false, max: 120 });
  data.observacoes = readText('observacoes', 'Observações', { required: false, max: 1000, multiline: true });

  // Data de ativação (opcional, formato ISO aaaa-mm-dd)
  var dataRaw = toText_(input.dataAtivacao).trim();
  if (dataRaw === '') {
    data.dataAtivacao = '';
  } else if (!isValidDateOnly_(dataRaw)) {
    addError('dataAtivacao', 'Informe uma data de ativação válida.');
    data.dataAtivacao = '';
  } else {
    data.dataAtivacao = dataRaw;
  }

  var fieldNames = Object.keys(errors);
  if (fieldNames.length > 0) {
    throw new AppError_('VALIDATION_ERROR', 'Verifique os campos destacados e tente novamente.', errors);
  }

  return data;
}

function parseDecimal_(value) {
  if (typeof value === 'number') {
    return isFinite(value) ? value : null;
  }
  var text = toText_(value).trim();
  if (text === '') {
    return null;
  }
  // Aceita vírgula como separador decimal (pt-BR), desde que não haja ponto junto.
  if (text.indexOf(',') !== -1) {
    if (text.indexOf('.') !== -1) {
      return null;
    }
    text = text.replace(',', '.');
  }
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(text)) {
    return null;
  }
  var number = Number(text);
  return isFinite(number) ? number : null;
}

function roundTo_(value, decimals) {
  var factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function isValidDateOnly_(text) {
  var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) {
    return false;
  }
  var year = parseInt(match[1], 10);
  var month = parseInt(match[2], 10);
  var day = parseInt(match[3], 10);
  if (year < 1900 || year > 2200) {
    return false;
  }
  var date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}
