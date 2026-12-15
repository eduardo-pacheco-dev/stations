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

var ERB_HEADERS_ = [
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

var ERB_OPTIONS_ = {
  operadora: ['Vivo', 'Claro', 'TIM', 'Oi', 'Algar Telecom', 'Outra'],
  tecnologia: ['5G NR', '4G LTE', '3G UMTS', '2G GSM', 'NB-IoT'],
  status: ['Ativa', 'Em manutenção', 'Inativa', 'Planejada'],
  tipoEstrutura: ['Torre', 'Rooftop', 'Monopolo', 'Poste', 'Small Cell', 'Outra'],
  uf: [
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
    'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
    'SP', 'SE', 'TO'
  ]
};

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
      var normalized = validateErbInput_(dados);
      var now = new Date().toISOString();
      var record = {
        id: nextErbId_(sheet),
        nome: normalized.nome,
        operadora: normalized.operadora,
        tecnologia: normalized.tecnologia,
        status: normalized.status,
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

      var normalized = validateErbInput_(dados);
      var existing = rowToRecord_(sheet.getRange(rowIndex, 1, 1, ERB_HEADERS_.length).getValues()[0]);
      var now = new Date().toISOString();
      var record = {
        id: erbId,
        nome: normalized.nome,
        operadora: normalized.operadora,
        tecnologia: normalized.tecnologia,
        status: normalized.status,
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

  if (!headersMatch_(currentHeaders)) {
    if (lastRow <= 1) {
      // Aba vazia (ou apenas com cabeçalho antigo): pode ser reinicializada com segurança.
      initializeSheet_(sheet);
      return sheet;
    }
    throw new AppError_(
      'CONFIG_ERROR',
      'A aba "' + ERB_SHEET_NAME_ + '" da planilha possui colunas diferentes do esperado. ' +
        'Restaure o cabeçalho original ou defina outra planilha na propriedade SPREADSHEET_ID.'
    );
  }

  return sheet;
}

function headersMatch_(currentHeaders) {
  if (currentHeaders.length < ERB_HEADERS_.length) {
    return false;
  }
  for (var i = 0; i < ERB_HEADERS_.length; i++) {
    if (currentHeaders[i] !== ERB_HEADERS_[i]) {
      return false;
    }
  }
  // Colunas extras não são permitidas: evitariam a leitura correta da linha.
  for (var j = ERB_HEADERS_.length; j < currentHeaders.length; j++) {
    if (currentHeaders[j] !== '') {
      return false;
    }
  }
  return true;
}

function initializeSheet_(sheet) {
  var width = ERB_HEADERS_.length;
  var maxRows = Math.max(sheet.getMaxRows(), 2);

  // Limpa eventual cabeçalho antigo antes de reescrever a estrutura.
  if (sheet.getLastColumn() > 0) {
    sheet.getRange(1, 1, 1, sheet.getLastColumn()).clearContent();
  }

  var headerRange = sheet.getRange(1, 1, 1, width);
  headerRange
    .setValues([ERB_HEADERS_])
    .setBackground('#161616')
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontFamily('IBM Plex Sans')
    .setFontSize(10)
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 36);
  sheet.setFrozenRows(1);

  // Colunas de texto são formatadas como texto puro: preserva CEPs, códigos e
  // datas ISO. Latitude, longitude e altura permanecem numéricas.
  var textColumns = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 15, 16, 17, 18, 19];
  for (var t = 0; t < textColumns.length; t++) {
    sheet.getRange(2, textColumns[t], maxRows - 1, 1).setNumberFormat('@');
  }

  var widths = [100, 220, 130, 110, 130, 230, 80, 160, 50, 100, 100, 100, 130, 80, 190, 120, 300, 190, 190];
  for (var column = 0; column < widths.length; column++) {
    sheet.setColumnWidth(column + 1, widths[column]);
  }

  addListValidation_(sheet, 3, ERB_OPTIONS_.operadora, maxRows);
  addListValidation_(sheet, 4, ERB_OPTIONS_.tecnologia, maxRows);
  addListValidation_(sheet, 5, ERB_OPTIONS_.status, maxRows);
  addListValidation_(sheet, 9, ERB_OPTIONS_.uf, maxRows);
  addListValidation_(sheet, 13, ERB_OPTIONS_.tipoEstrutura, maxRows);

  try {
    var statusRange = sheet.getRange(2, 5, maxRows - 1, 1);
    var rules = [
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('Ativa').setBackground('#defbe6').setFontColor('#0e6027').setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('Em manutenção').setBackground('#fcf4d6').setFontColor('#684e00').setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('Inativa').setBackground('#e0e0e0').setFontColor('#393939').setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule()
        .whenTextEqualTo('Planejada').setBackground('#e8daff').setFontColor('#491d8b').setRanges([statusRange]).build()
    ];
    sheet.setConditionalFormatRules(rules);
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
  var textColumns = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 15, 16, 17, 18, 19];
  for (var t = 0; t < textColumns.length; t++) {
    sheet.getRange(maxRows + 1, textColumns[t], extraRows, 1).setNumberFormat('@');
  }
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

function rowToRecord_(row) {
  return {
    id: toText_(row[0]),
    nome: fromSheetText_(row[1]),
    operadora: fromSheetText_(row[2]),
    tecnologia: fromSheetText_(row[3]),
    status: fromSheetText_(row[4]),
    logradouro: fromSheetText_(row[5]),
    numero: fromSheetText_(row[6]),
    cidade: fromSheetText_(row[7]),
    uf: fromSheetText_(row[8]),
    cep: fromSheetText_(row[9]),
    latitude: toNumberOrNull_(row[10]),
    longitude: toNumberOrNull_(row[11]),
    tipoEstrutura: fromSheetText_(row[12]),
    altura: toNumberOrNull_(row[13]),
    bandas: fromSheetText_(row[14]),
    dataAtivacao: toDateOnlyText_(row[15]),
    observacoes: fromSheetText_(row[16]),
    criadoEm: toIsoText_(row[17]),
    atualizadoEm: toIsoText_(row[18])
  };
}

function recordToRow_(record) {
  return [
    record.id,
    toSheetText_(record.nome),
    toSheetText_(record.operadora),
    toSheetText_(record.tecnologia),
    toSheetText_(record.status),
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
  var next = Math.max(maxExisting, lastIssued) + 1;
  properties.setProperty(ERB_COUNTER_KEY_, String(next));
  return 'ERB-' + String(next).padStart(4, '0');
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

function validateErbInput_(input) {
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

  data.nome = readText('nome', 'Nome', { required: true, max: 100 });
  data.operadora = readEnum('operadora', 'Operadora', ERB_OPTIONS_.operadora, true);
  data.tecnologia = readEnum('tecnologia', 'Tecnologia', ERB_OPTIONS_.tecnologia, true);
  data.status = readEnum('status', 'Status', ERB_OPTIONS_.status, true);
  data.logradouro = readText('logradouro', 'Logradouro', { required: true, max: 150 });
  data.numero = readText('numero', 'Número', { required: false, max: 20 });
  data.cidade = readText('cidade', 'Cidade', { required: true, max: 80 });
  data.uf = readEnum('uf', 'UF', ERB_OPTIONS_.uf, true).toUpperCase();
  data.tipoEstrutura = readEnum('tipoEstrutura', 'Tipo de estrutura', ERB_OPTIONS_.tipoEstrutura, true);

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
