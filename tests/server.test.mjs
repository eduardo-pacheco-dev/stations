import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const codePath = path.resolve(__dirname, '../apps-script/Code.gs');
const source = readFileSync(codePath, 'utf8');

/* -------------------------------------------------------------------------- */
/* Mock mínimo do Google Apps Script (SpreadsheetApp, LockService etc.)       */
/* -------------------------------------------------------------------------- */

class FakeRange {
  constructor(sheet, row, column, numRows = 1, numColumns = 1) {
    this.sheet = sheet;
    this.row = row;
    this.column = column;
    this.numRows = numRows;
    this.numColumns = numColumns;
  }

  getValues() {
    const values = [];
    for (let r = 0; r < this.numRows; r++) {
      const rowValues = [];
      for (let c = 0; c < this.numColumns; c++) {
        const value = this.sheet._getCell(this.row + r, this.column + c);
        rowValues.push(value === undefined || value === null ? '' : value);
      }
      values.push(rowValues);
    }
    return values;
  }

  setValues(values) {
    if (values.length !== this.numRows || values.some((row) => row.length !== this.numColumns)) {
      throw new Error('Dimensões inválidas em setValues');
    }
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numColumns; c++) {
        this.sheet._setCell(this.row + r, this.column + c, values[r][c]);
      }
    }
    return this;
  }

  clearContent() {
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numColumns; c++) {
        this.sheet._setCell(this.row + r, this.column + c, '');
      }
    }
    return this;
  }

  setNumberFormat(format) {
    this.sheet.numberFormats.push({ row: this.row, column: this.column, numRows: this.numRows, format });
    return this;
  }

  setDataValidation(rule) {
    this.sheet.validations.push({ row: this.row, column: this.column, numRows: this.numRows, rule });
    return this;
  }
}

for (const method of [
  'setBackground',
  'setFontColor',
  'setFontWeight',
  'setFontFamily',
  'setFontSize',
  'setVerticalAlignment',
  'setNote',
]) {
  FakeRange.prototype[method] = function chain() {
    return this;
  };
}

class FakeSheet {
  constructor(name, maxRows = 1000) {
    this.name = name;
    this._rows = [];
    this.maxRows = maxRows;
    this.maxColumns = 26;
    this.frozenRows = 0;
    this.numberFormats = [];
    this.validations = [];
    this.conditionalFormatRules = [];
    this.rowHeights = {};
    this.columnWidths = {};
  }

  getName() {
    return this.name;
  }

  setName(name) {
    this.name = name;
    return this;
  }

  getMaxRows() {
    return this.maxRows;
  }

  getMaxColumns() {
    return this.maxColumns;
  }

  _getCell(row, column) {
    const rowValues = this._rows[row - 1];
    return rowValues ? rowValues[column - 1] : undefined;
  }

  _setCell(row, column, value) {
    assert.ok(row >= 1 && column >= 1, `Célula inválida: ${row},${column}`);
    if (row > this.maxRows || column > this.maxColumns) {
      throw new Error(`Fora dos limites da planilha: ${row},${column}`);
    }
    while (this._rows.length < row) {
      this._rows.push([]);
    }
    const rowValues = this._rows[row - 1];
    while (rowValues.length < column) {
      rowValues.push('');
    }
    rowValues[column - 1] = value;
  }

  getLastRow() {
    for (let r = this._rows.length - 1; r >= 0; r--) {
      const rowValues = this._rows[r] || [];
      if (rowValues.some((value) => value !== '' && value !== null && value !== undefined)) {
        return r + 1;
      }
    }
    return 0;
  }

  getLastColumn() {
    let lastColumn = 0;
    for (const rowValues of this._rows) {
      if (!rowValues) continue;
      for (let c = rowValues.length - 1; c >= 0; c--) {
        const value = rowValues[c];
        if (value !== '' && value !== null && value !== undefined) {
          lastColumn = Math.max(lastColumn, c + 1);
          break;
        }
      }
    }
    return lastColumn;
  }

  getRange(row, column, numRows = 1, numColumns = 1) {
    if (typeof row === 'string') {
      throw new Error('O backend não deve usar notação A1');
    }
    return new FakeRange(this, row, column, numRows, numColumns);
  }

  deleteRow(row) {
    this._rows.splice(row - 1, 1);
  }

  insertRowsAfter(row, count) {
    assert.ok(row >= 1 && count > 0);
    this.maxRows += count;
  }

  insertColumnAfter(column) {
    assert.ok(column >= 1 && column <= this.maxColumns, `Coluna inválida: ${column}`);
    this.maxColumns += 1;
    for (const rowValues of this._rows) {
      if (rowValues) {
        rowValues.splice(column, 0, '');
      }
    }
    for (const validation of this.validations) {
      if (validation.column > column) {
        validation.column += 1;
      }
    }
    for (const format of this.numberFormats) {
      if (format.column > column) {
        format.column += 1;
      }
    }
  }

  insertColumnsBefore(column, howMany) {
    assert.ok(column >= 1 && column <= this.maxColumns, `Coluna inválida: ${column}`);
    assert.ok(howMany > 0);
    this.maxColumns += howMany;
    for (const rowValues of this._rows) {
      if (rowValues) {
        rowValues.splice(column - 1, 0, ...new Array(howMany).fill(''));
      }
    }
    for (const validation of this.validations) {
      if (validation.column >= column) {
        validation.column += howMany;
      }
    }
    for (const format of this.numberFormats) {
      if (format.column >= column) {
        format.column += howMany;
      }
    }
  }

  setFrozenRows(count) {
    this.frozenRows = count;
  }

  setRowHeight(row, height) {
    this.rowHeights[row] = height;
  }

  setColumnWidth(column, width) {
    this.columnWidths[column] = width;
  }

  setConditionalFormatRules(rules) {
    this.conditionalFormatRules = rules;
  }
}

class FakeSpreadsheet {
  constructor(id, name) {
    this.id = id;
    this.name = name;
    this.sheets = [new FakeSheet('Sheet1')];
    this.deletedSheetNames = [];
  }

  getId() {
    return this.id;
  }

  getName() {
    return this.name;
  }

  getSheets() {
    return this.sheets;
  }

  getSheetByName(name) {
    return this.sheets.find((sheet) => sheet.getName() === name) || null;
  }

  insertSheet(name) {
    if (this.getSheetByName(name)) {
      throw new Error(`A aba ${name} já existe`);
    }
    const sheet = new FakeSheet(name);
    this.sheets.push(sheet);
    return sheet;
  }

  deleteSheet(sheet) {
    this.sheets = this.sheets.filter((candidate) => candidate !== sheet);
    this.deletedSheetNames.push(sheet.getName());
  }
}

function createApp(options = {}) {
  const state = {
    spreadsheets: [],
    nextSpreadsheetId: 1,
    properties: new Map(Object.entries(options.properties || {})),
    activeSpreadsheet: null,
    lockAvailable: true,
    lockTimeout: null,
    logs: [],
  };

  const SpreadsheetApp = {
    create(name) {
      const spreadsheet = new FakeSpreadsheet(`sheet-${state.nextSpreadsheetId++}`, name);
      state.spreadsheets.push(spreadsheet);
      return spreadsheet;
    },
    openById(id) {
      const spreadsheet = state.spreadsheets.find((candidate) => candidate.getId() === id);
      if (!spreadsheet) {
        throw new Error(`Planilha não encontrada: ${id}`);
      }
      return spreadsheet;
    },
    getActiveSpreadsheet() {
      return state.activeSpreadsheet;
    },
    newConditionalFormatRule() {
      const rule = {
        whenTextEqualTo(text) {
          rule.text = text;
          return rule;
        },
        setBackground() {
          return rule;
        },
        setFontColor() {
          return rule;
        },
        setRanges(ranges) {
          rule.ranges = ranges;
          return rule;
        },
        build() {
          return rule;
        },
      };
      return rule;
    },
    newDataValidation() {
      const validation = {
        requireValueInList(values, showDropdown) {
          validation.values = values;
          validation.showDropdown = showDropdown;
          return validation;
        },
        setAllowInvalid(allowInvalid) {
          validation.allowInvalid = allowInvalid;
          return validation;
        },
        build() {
          return validation;
        },
      };
      return validation;
    },
  };

  const PropertiesService = {
    getScriptProperties() {
      return {
        getProperty(key) {
          return state.properties.has(key) ? state.properties.get(key) : null;
        },
        setProperty(key, value) {
          state.properties.set(key, String(value));
        },
        deleteProperty(key) {
          state.properties.delete(key);
        },
      };
    },
  };

  const LockService = {
    getScriptLock() {
      return {
        tryLock(timeout) {
          state.lockTimeout = timeout;
          return state.lockAvailable;
        },
        releaseLock() {},
      };
    },
  };

  const HtmlService = {
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' },
    createHtmlOutputFromFile(filename) {
      const output = {
        filename,
        title: '',
        metaTags: [],
        xFrameOptionsMode: 'DEFAULT',
        setTitle(title) {
          output.title = title;
          return output;
        },
        addMetaTag(name, content) {
          output.metaTags.push({ name, content });
          return output;
        },
        setXFrameOptionsMode(mode) {
          output.xFrameOptionsMode = mode;
          return output;
        },
      };
      return output;
    },
  };

  const Utilities = {
    formatDate(date, _timeZone, format) {
      if (format === 'yyyy-MM-dd') {
        return date.toISOString().slice(0, 10);
      }
      return date.toISOString();
    },
  };

  const Session = {
    getScriptTimeZone() {
      return 'America/Sao_Paulo';
    },
    getActiveUser() {
      return {
        getEmail() {
          return 'teste@aflengenharia.com';
        },
      };
    },
  };

  const sandbox = {
    SpreadsheetApp,
    PropertiesService,
    LockService,
    HtmlService,
    Utilities,
    Session,
    console: {
      log: (...args) => state.logs.push(['log', ...args]),
      warn: (...args) => state.logs.push(['warn', ...args]),
      error: (...args) => state.logs.push(['error', ...args]),
    },
    __state: state,
  };

  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: codePath });
  sandbox.__state = state;

  if (options.activeSpreadsheet) {
    state.activeSpreadsheet = options.activeSpreadsheet;
    state.spreadsheets.push(options.activeSpreadsheet);
  }

  return sandbox;
}

// Objetos criados dentro do contexto do vm possuem outro protótipo; converter
// para JSON evita falsos negativos em assert.deepEqual.
function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

function validInput(overrides = {}) {
  return {
    siteId: 'SPO-0135',
    endId: 'END-0135',
    operadora: 'Vivo',
    tecnologia: '5G NR',
    status: 'Ativa',
    logradouro: 'Avenida Paulista',
    numero: '1578',
    cidade: 'São Paulo',
    uf: 'SP',
    cep: '01310100',
    latitude: '-23,5614',
    longitude: '-46,6559',
    tipoEstrutura: 'Rooftop',
    altura: '42.5',
    bandas: '700 MHz, 2,1 GHz, 3,5 GHz',
    dataAtivacao: '2024-03-15',
    observacoes: 'Estação de referência.\nSem intercorrências.',
    ...overrides,
  };
}

function getSheet(app) {
  const spreadsheet = app.__state.spreadsheets[0];
  return spreadsheet.getSheetByName('ERBs');
}

function getRawDataRows(app) {
  const sheet = getSheet(app);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  return sheet.getRange(2, 1, lastRow - 1, 22).getValues();
}

/* -------------------------------------------------------------------------- */
/* Testes                                                                     */
/* -------------------------------------------------------------------------- */

test('doGet serve o HTML Index com título e viewport', () => {
  const app = createApp();
  const output = app.doGet();
  assert.equal(output.filename, 'Index');
  assert.equal(output.title, 'Gestão de ERBs');
  assert.deepEqual(output.metaTags, [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }]);
  assert.equal(output.xFrameOptionsMode, 'ALLOWALL');
});

test('primeira leitura cria a planilha, a aba ERBs e o cabeçalho', () => {
  const app = createApp();
  const response = app.listarErbs();

  assert.equal(response.ok, true);
  assert.deepEqual(plain(response.data), []);

  assert.equal(app.__state.spreadsheets.length, 1);
  const spreadsheet = app.__state.spreadsheets[0];
  assert.equal(spreadsheet.getName(), 'Base de ERBs — Gestão de Estações');
  assert.equal(app.__state.properties.get('ERB_SPREADSHEET_ID'), spreadsheet.getId());

  const sheet = spreadsheet.getSheetByName('ERBs');
  assert.ok(sheet, 'A aba ERBs deve existir');
  assert.equal(sheet.frozenRows, 1);
  assert.deepEqual(sheet.getRange(1, 1, 1, 22).getValues()[0], plain(app.ERB_HEADERS_));
  assert.deepEqual(plain(app.ERB_HEADERS_.slice(0, 4)), ['id', 'siteId', 'endId', 'operadora']);

  // A planilha padrão criada pelo SpreadsheetApp foi renomeada para ERBs e a
  // aba Configuracoes foi criada com as listas padrão.
  assert.equal(spreadsheet.getSheets().length, 2);
  const configSheet = spreadsheet.getSheetByName('Configuracoes');
  assert.ok(configSheet, 'A aba Configuracoes deve existir');
  assert.deepEqual(configSheet.getRange(1, 1, 1, 3).getValues()[0], ['tipo', 'valor', 'criadoEm']);
  const configRows = configSheet.getRange(2, 1, configSheet.getLastRow() - 1, 2).getValues();
  assert.deepEqual(
    plain(configRows.filter((row) => row[0] === 'operadora').map((row) => row[1])),
    ['Vivo', 'Claro', 'TIM', 'Oi', 'Algar Telecom', 'Outra']
  );
  assert.deepEqual(
    plain(configRows.filter((row) => row[0] === 'tecnologia').map((row) => row[1])),
    ['5G NR', '4G LTE', '3G UMTS', '2G GSM', 'NB-IoT']
  );
  assert.deepEqual(
    plain(configRows.filter((row) => row[0] === 'status').map((row) => row[1])),
    ['Ativa', 'Em manutenção', 'Inativa', 'Planejada']
  );
  assert.equal(sheet.validations.length, 5);
  assert.deepEqual(sheet.conditionalFormatRules.length, 4);

  // Chamadas seguintes reutilizam a mesma planilha.
  app.listarErbs();
  assert.equal(app.__state.spreadsheets.length, 1);
  assert.equal(app.__state.spreadsheets[0].getSheets().length, 2);
});

test('criarErb valida, normaliza e persiste a ERB na planilha', () => {
  const app = createApp();
  const response = app.criarErb(validInput());

  assert.equal(response.ok, true, JSON.stringify(response.error));
  const record = response.data;
  assert.equal(record.id, 'ERB-0001');
  assert.equal(record.siteId, 'SPO-0135');
  assert.equal(record.endId, 'END-0135');
  assert.equal(record.detentora, '');
  assert.equal(record.idDetentora, '');
  assert.equal(record.uf, 'SP');
  assert.equal(record.cep, '01310-100');
  assert.equal(record.latitude, -23.5614);
  assert.equal(record.longitude, -46.6559);
  assert.equal(record.altura, 42.5);
  assert.equal(record.dataAtivacao, '2024-03-15');
  assert.equal(record.observacoes, 'Estação de referência.\nSem intercorrências.');
  assert.match(record.criadoEm, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(record.criadoEm, record.atualizadoEm);

  const rows = getRawDataRows(app);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0], 'ERB-0001');
  assert.equal(rows[0][1], 'SPO-0135');
  assert.equal(rows[0][2], 'END-0135');
  assert.equal(rows[0][3], 'Vivo');
  assert.equal(rows[0][6], '');
  assert.equal(rows[0][7], '');
  assert.equal(rows[0][12], '01310-100');
  assert.equal(typeof rows[0][13], 'number');
  assert.equal(rows[0][13], -23.5614);
  assert.equal(typeof rows[0][16], 'number');
  assert.equal(rows[0][16], 42.5);

  const list = app.listarErbs();
  assert.equal(list.ok, true);
  assert.equal(list.data.length, 1);
  assert.deepEqual(list.data[0], record);

  const fetched = app.obterErb('ERB-0001');
  assert.equal(fetched.ok, true);
  assert.deepEqual(fetched.data, record);
});

test('criarErb aceita campos opcionais vazios e limites de coordenadas', () => {
  const app = createApp();
  const response = app.criarErb(
    validInput({
      numero: '',
      cep: '',
      altura: '',
      bandas: '',
      dataAtivacao: '',
      observacoes: '   ',
      latitude: '-90',
      longitude: '180',
    })
  );

  assert.equal(response.ok, true, JSON.stringify(response.error));
  assert.equal(response.data.numero, '');
  assert.equal(response.data.cep, '');
  assert.equal(response.data.altura, null);
  assert.equal(response.data.bandas, '');
  assert.equal(response.data.dataAtivacao, '');
  assert.equal(response.data.observacoes, '');
  assert.equal(response.data.latitude, -90);
  assert.equal(response.data.longitude, 180);

  const rows = getRawDataRows(app);
  assert.equal(rows[0][12], '');
  assert.equal(rows[0][16], '');
});

test('criarErb retorna erros por campo sem gravar dados inválidos', () => {
  const app = createApp();
  const response = app.criarErb({
    siteId: '',
    endId: '',
    operadora: 'Nextel',
    tecnologia: '',
    status: 'Desligada',
    logradouro: '',
    numero: 'x'.repeat(21),
    cidade: '',
    uf: 'XX',
    cep: '1234',
    latitude: 'abc',
    longitude: '181',
    tipoEstrutura: '',
    altura: '-5',
    bandas: '',
    dataAtivacao: '2026-02-30',
    observacoes: '',
  });

  assert.equal(response.ok, false);
  assert.equal(response.error.code, 'VALIDATION_ERROR');
  const fields = response.error.fields;
  for (const field of [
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
    'dataAtivacao',
  ]) {
    assert.ok(fields[field], `Esperava erro no campo ${field}`);
  }
  assert.equal(getRawDataRows(app).length, 0);

  for (const invalid of [null, undefined, 'texto', [], 42]) {
    const bad = app.criarErb(invalid);
    assert.equal(bad.ok, false);
    assert.equal(bad.error.code, 'VALIDATION_ERROR');
    assert.equal(bad.error.fields._form, 'Dados da ERB inválidos.');
  }
});

test('validação rejeita coordenadas e altura fora dos limites e datas inexistentes', () => {
  const app = createApp();

  const cases = [
    [{ latitude: '90.0001' }, 'latitude'],
    [{ latitude: '-91' }, 'latitude'],
    [{ latitude: '' }, 'latitude'],
    [{ longitude: '-180.5' }, 'longitude'],
    [{ longitude: 'abc' }, 'longitude'],
    [{ longitude: '' }, 'longitude'],
    [{ altura: '0' }, 'altura'],
    [{ altura: '300.1' }, 'altura'],
    [{ altura: 'abc' }, 'altura'],
    [{ dataAtivacao: '15/03/2024' }, 'dataAtivacao'],
    [{ dataAtivacao: '2023-02-29' }, 'dataAtivacao'],
    [{ dataAtivacao: '2026-13-01' }, 'dataAtivacao'],
    [{ uf: 'sp' }, 'uf'],
    [{ cep: '123456789' }, 'cep'],
    [{ siteId: 'x'.repeat(101) }, 'siteId'],
    [{ endId: 'x'.repeat(101) }, 'endId'],
    [{ observacoes: 'x'.repeat(1001) }, 'observacoes'],
  ];

  for (const [override, field] of cases) {
    const response = app.criarErb(validInput(override));
    assert.equal(response.ok, false, `Esperava falha para ${JSON.stringify(override)}`);
    assert.equal(response.error.code, 'VALIDATION_ERROR');
    assert.ok(response.error.fields[field], `Esperava erro no campo ${field} para ${JSON.stringify(override)}`);
  }

  // Ano bissexto e limites exatos são aceitos.
  const leap = app.criarErb(validInput({ dataAtivacao: '2024-02-29', latitude: '90', longitude: '-180', altura: '300' }));
  assert.equal(leap.ok, true, JSON.stringify(leap.error));

  // Ponto e vírgula juntos não são aceitos como separador decimal.
  const ambiguous = app.criarErb(validInput({ latitude: '-23.5,4' }));
  assert.equal(ambiguous.ok, false);
  assert.ok(ambiguous.error.fields.latitude);
});

test('atualizarErb altera os dados, preserva criadoEm e atualiza atualizadoEm', async () => {
  const app = createApp();
  const created = app.criarErb(validInput()).data;
  await new Promise((resolve) => setTimeout(resolve, 8));

  const updatedResponse = app.atualizarErb(
    created.id,
    validInput({
      siteId: 'SPO-0199',
      endId: 'END-0199',
      status: 'Em manutenção',
      tecnologia: '4G LTE',
      latitude: '-23.560000',
      altura: '45',
      observacoes: 'Manutenção preventiva agendada.',
    })
  );

  assert.equal(updatedResponse.ok, true, JSON.stringify(updatedResponse.error));
  const updated = updatedResponse.data;
  assert.equal(updated.id, created.id);
  assert.equal(updated.siteId, 'SPO-0199');
  assert.equal(updated.endId, 'END-0199');
  assert.equal(updated.status, 'Em manutenção');
  assert.equal(updated.tecnologia, '4G LTE');
  assert.equal(updated.latitude, -23.56);
  assert.equal(updated.altura, 45);
  assert.equal(updated.criadoEm, created.criadoEm);
  assert.notEqual(updated.atualizadoEm, created.atualizadoEm);
  assert.ok(updated.atualizadoEm > created.atualizadoEm);

  const list = app.listarErbs();
  assert.equal(list.data.length, 1);
  assert.deepEqual(list.data[0], updated);
  assert.equal(getRawDataRows(app)[0][1], 'SPO-0199');
  assert.equal(getRawDataRows(app)[0][2], 'END-0199');

  const missing = app.atualizarErb('ERB-9999', validInput());
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, 'NOT_FOUND');

  const invalid = app.atualizarErb(created.id, validInput({ siteId: '' }));
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error.code, 'VALIDATION_ERROR');
  assert.ok(invalid.error.fields.siteId);

  const invalidEnd = app.atualizarErb(created.id, validInput({ endId: '' }));
  assert.equal(invalidEnd.ok, false);
  assert.equal(invalidEnd.error.code, 'VALIDATION_ERROR');
  assert.ok(invalidEnd.error.fields.endId);

  const noId = app.atualizarErb('', validInput());
  assert.equal(noId.ok, false);
  assert.equal(noId.error.code, 'VALIDATION_ERROR');
  assert.ok(noId.error.fields.id);
});

test('excluirErb remove a linha e o contador de códigos não reutiliza IDs', () => {
  const app = createApp();
  const first = app.criarErb(validInput({ siteId: 'SITE-0001', endId: 'END-1001' })).data;
  const second = app.criarErb(validInput({ siteId: 'SITE-0002', endId: 'END-1002' })).data;
  const third = app.criarErb(validInput({ siteId: 'SITE-0003', endId: 'END-1003' })).data;
  assert.deepEqual([first.id, second.id, third.id], ['ERB-0001', 'ERB-0002', 'ERB-0003']);

  const deleted = app.excluirErb(second.id);
  assert.equal(deleted.ok, true);
  assert.deepEqual(plain(deleted.data), { id: 'ERB-0002' });

  const list = app.listarErbs();
  assert.deepEqual(plain(list.data.map((item) => item.id)), ['ERB-0001', 'ERB-0003']);
  assert.deepEqual(plain(list.data.map((item) => item.siteId)), ['SITE-0001', 'SITE-0003']);
  assert.deepEqual(plain(list.data.map((item) => item.endId)), ['END-1001', 'END-1003']);

  const missing = app.excluirErb(second.id);
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, 'NOT_FOUND');

  // Mesmo excluindo a última ERB, o próximo código é novo.
  app.excluirErb(third.id);
  const fourth = app.criarErb(validInput({ siteId: 'SITE-0004', endId: 'END-1004' })).data;
  assert.equal(fourth.id, 'ERB-0004');
  assert.deepEqual(plain(app.listarErbs().data.map((item) => item.id)), ['ERB-0001', 'ERB-0004']);

  const fetchedMissing = app.obterErb('ERB-0004');
  assert.equal(fetchedMissing.ok, true);
  const fetchedDeleted = app.obterErb('ERB-0002');
  assert.equal(fetchedDeleted.ok, false);
  assert.equal(fetchedDeleted.error.code, 'NOT_FOUND');
});

test('amplia a aba automaticamente ao atingir o limite de linhas', () => {
  const app = createApp();
  app.criarErb(validInput({ siteId: 'SITE-0001', endId: 'END-1001' }));
  app.criarErb(validInput({ siteId: 'SITE-0002', endId: 'END-1002' }));
  const sheet = getSheet(app);
  sheet.maxRows = 2;

  const third = app.criarErb(validInput({ siteId: 'SITE-0003', endId: 'END-1003' }));
  assert.equal(third.ok, true, JSON.stringify(third.error));
  assert.equal(sheet.getMaxRows(), 102);
  assert.equal(app.listarErbs().data.length, 3);

  const formats = sheet.numberFormats.filter((entry) => entry.row === 3 && entry.numRows === 100);
  assert.equal(formats.length, 19);
  assert.ok(formats.every((entry) => entry.format === '@'));
});

test('conteúdo interpretável como fórmula é neutralizado na planilha e preservado na API', () => {
  const app = createApp();
  const dangerous = validInput({
    siteId: '=SUM(1,2)',
    endId: '@END',
    detentora: '+DET',
    idDetentora: '@ID',
    logradouro: '+Rua das Palmeiras',
    numero: '@cmd',
    bandas: '-700 MHz',
    observacoes: '=HYPERLINK("https://example.com","clique")',
  });

  const created = app.criarErb(dangerous);
  assert.equal(created.ok, true, JSON.stringify(created.error));

  const raw = getRawDataRows(app)[0];
  assert.equal(raw[1], "'=SUM(1,2)");
  assert.equal(raw[2], "'@END");
  assert.equal(raw[6], "'+DET");
  assert.equal(raw[7], "'@ID");
  assert.equal(raw[8], "'+Rua das Palmeiras");
  assert.equal(raw[9], "'@cmd");
  assert.equal(raw[17], "'-700 MHz");
  assert.equal(raw[19], "'=HYPERLINK(\"https://example.com\",\"clique\")");

  const loaded = app.listarErbs().data[0];
  assert.equal(loaded.siteId, '=SUM(1,2)');
  assert.equal(loaded.endId, '@END');
  assert.equal(loaded.detentora, '+DET');
  assert.equal(loaded.idDetentora, '@ID');
  assert.equal(loaded.logradouro, '+Rua das Palmeiras');
  assert.equal(loaded.numero, '@cmd');
  assert.equal(loaded.bandas, '-700 MHz');
  assert.equal(loaded.observacoes, '=HYPERLINK("https://example.com","clique")');

  // Atualizar com os dados retornados não deve duplicar o apóstrofo.
  const updated = app.atualizarErb(created.data.id, { ...loaded, status: 'Inativa' });
  assert.equal(updated.ok, true, JSON.stringify(updated.error));
  assert.equal(updated.data.siteId, '=SUM(1,2)');
  assert.equal(updated.data.endId, '@END');
  assert.equal(updated.data.detentora, '+DET');
  assert.equal(updated.data.idDetentora, '@ID');
  assert.equal(getRawDataRows(app)[0][1], "'=SUM(1,2)");
  assert.equal(getRawDataRows(app)[0][2], "'@END");
  assert.equal(getRawDataRows(app)[0][6], "'+DET");
  assert.equal(getRawDataRows(app)[0][7], "'@ID");
  assert.equal(app.listarErbs().data[0].siteId, '=SUM(1,2)');
  assert.equal(app.listarErbs().data[0].detentora, '+DET');
});

test('retorna BUSY quando o bloqueio do script está indisponível', () => {
  const app = createApp();
  app.__state.lockAvailable = false;

  const response = app.listarErbs();
  assert.equal(response.ok, false);
  assert.equal(response.error.code, 'BUSY');
  assert.equal(app.__state.lockTimeout, 20000);
  assert.equal(app.__state.spreadsheets.length, 0);

  app.__state.lockAvailable = true;
  assert.equal(app.listarErbs().ok, true);
});

test('detecta cabeçalho alterado em aba com dados e retorna CONFIG_ERROR', () => {
  const app = createApp();
  app.criarErb(validInput());
  const sheet = getSheet(app);
  sheet.getRange(1, 4).setValues([['operadora_renomeada']]);

  const response = app.listarErbs();
  assert.equal(response.ok, false);
  assert.equal(response.error.code, 'CONFIG_ERROR');
  assert.match(response.error.message, /colunas diferentes do esperado/);
});

test('respeita a propriedade SPREADSHEET_ID e a planilha vinculada', () => {
  // Planilha existente definida via propriedade.
  const external = new FakeSpreadsheet('externo-123', 'Planilha da operação');
  const app = createApp({ properties: { SPREADSHEET_ID: 'externo-123' } });
  app.__state.spreadsheets.push(external);

  const created = app.criarErb(validInput());
  assert.equal(created.ok, true, JSON.stringify(created.error));
  assert.equal(external.getSheetByName('ERBs').getLastRow(), 2);
  assert.equal(app.__state.properties.has('ERB_SPREADSHEET_ID'), false);
  assert.equal(app.__state.spreadsheets.length, 1);

  // Script container-bound: usa a planilha ativa/vinculada.
  const bound = new FakeSpreadsheet('bound-456', 'Planilha vinculada');
  const boundApp = createApp({ activeSpreadsheet: bound });
  assert.equal(boundApp.listarErbs().ok, true);
  assert.equal(bound.getSheetByName('ERBs').getLastRow(), 1);
  assert.equal(boundApp.__state.properties.has('ERB_SPREADSHEET_ID'), false);

  // SPREADSHEET_ID inválido gera erro claro de configuração.
  const broken = createApp({ properties: { SPREADSHEET_ID: 'nao-existe' } });
  const brokenResponse = broken.listarErbs();
  assert.equal(brokenResponse.ok, false);
  assert.equal(brokenResponse.error.code, 'DATABASE_UNAVAILABLE');
});

test('recria a planilha automaticamente se o ID salvo não existir mais', () => {
  const app = createApp({ properties: { ERB_SPREADSHEET_ID: 'planilha-apagada' } });
  const response = app.listarErbs();
  assert.equal(response.ok, true);
  assert.equal(app.__state.spreadsheets.length, 1);
  assert.notEqual(app.__state.properties.get('ERB_SPREADSHEET_ID'), 'planilha-apagada');
});

test('a aba ERBs com apenas cabeçalho antigo é reinicializada', () => {
  const spreadsheet = new FakeSpreadsheet('externo-999', 'Existente');
  const sheet = spreadsheet.insertSheet('ERBs');
  sheet.getRange(1, 1, 1, 2).setValues([['codigo', 'estacao']]);
  const app = createApp({ properties: { SPREADSHEET_ID: 'externo-999' } });
  app.__state.spreadsheets.push(spreadsheet);

  const response = app.listarErbs();
  assert.equal(response.ok, true);
  assert.deepEqual(sheet.getRange(1, 1, 1, 22).getValues()[0], plain(app.ERB_HEADERS_));
  assert.equal(sheet.getRange(1, 3).getValues()[0][0], 'endId');
});

test('migra automaticamente a aba da versão anterior (nome → siteId + endId) preservando os dados', () => {
  const spreadsheet = new FakeSpreadsheet('legado-123', 'Planilha legada');
  const sheet = spreadsheet.insertSheet('ERBs');
  const legacyHeaders = [
    'id', 'nome', 'operadora', 'tecnologia', 'status', 'logradouro', 'numero',
    'cidade', 'uf', 'cep', 'latitude', 'longitude', 'tipoEstrutura', 'altura',
    'bandas', 'dataAtivacao', 'observacoes', 'criadoEm', 'atualizadoEm',
  ];
  const legacyRow = [
    'ERB-0001', 'ERB Paulista', 'Vivo', '5G NR', 'Ativa', 'Avenida Paulista', '1578',
    'São Paulo', 'SP', '01310-200', -23.561684, -46.655981, 'Rooftop', 42,
    '700 MHz, 3,5 GHz', '2024-03-15', 'Estação legada.',
    '2024-03-01T10:00:00.000Z', '2026-12-10T12:00:00.000Z',
  ];
  sheet.getRange(1, 1, 1, legacyHeaders.length).setValues([legacyHeaders]);
  sheet.getRange(2, 1, 1, legacyRow.length).setValues([legacyRow]);

  const app = createApp({ properties: { SPREADSHEET_ID: 'legado-123' } });
  app.__state.spreadsheets.push(spreadsheet);

  const firstRead = app.listarErbs();
  assert.equal(firstRead.ok, true, JSON.stringify(firstRead.error));
  assert.equal(firstRead.data.length, 1);

  const migrated = firstRead.data[0];
  assert.equal(migrated.id, 'ERB-0001');
  assert.equal(migrated.siteId, 'ERB Paulista');
  assert.equal(migrated.endId, '');
  assert.equal(migrated.operadora, 'Vivo');
  assert.equal(migrated.tecnologia, '5G NR');
  assert.equal(migrated.status, 'Ativa');
  assert.equal(migrated.detentora, '');
  assert.equal(migrated.idDetentora, '');
  assert.equal(migrated.logradouro, 'Avenida Paulista');
  assert.equal(migrated.numero, '1578');
  assert.equal(migrated.cidade, 'São Paulo');
  assert.equal(migrated.uf, 'SP');
  assert.equal(migrated.cep, '01310-200');
  assert.equal(migrated.latitude, -23.561684);
  assert.equal(migrated.longitude, -46.655981);
  assert.equal(migrated.tipoEstrutura, 'Rooftop');
  assert.equal(migrated.altura, 42);
  assert.equal(migrated.bandas, '700 MHz, 3,5 GHz');
  assert.equal(migrated.dataAtivacao, '2024-03-15');
  assert.equal(migrated.observacoes, 'Estação legada.');
  assert.equal(migrated.criadoEm, '2024-03-01T10:00:00.000Z');
  assert.equal(migrated.atualizadoEm, '2026-12-10T12:00:00.000Z');

  // Estrutura nova: 22 colunas; endId, detentora e idDetentora vazios no legado.
  assert.deepEqual(sheet.getRange(1, 1, 1, 22).getValues()[0], plain(app.ERB_HEADERS_));
  const rawRow = sheet.getRange(2, 1, 1, 22).getValues()[0];
  assert.equal(rawRow[1], 'ERB Paulista');
  assert.equal(rawRow[2], '');
  assert.equal(rawRow[3], 'Vivo');
  assert.equal(rawRow[5], 'Ativa');
  assert.equal(rawRow[6], '');
  assert.equal(rawRow[7], '');
  assert.equal(rawRow[8], 'Avenida Paulista');
  assert.equal(rawRow[9], '1578');
  assert.equal(rawRow[10], 'São Paulo');
  assert.equal(rawRow[11], 'SP');
  assert.equal(rawRow[12], '01310-200');
  assert.equal(rawRow[13], -23.561684);
  assert.equal(rawRow[14], -46.655981);
  assert.equal(rawRow[15], 'Rooftop');
  assert.equal(rawRow[16], 42);
  assert.equal(rawRow[17], '700 MHz, 3,5 GHz');
  assert.equal(rawRow[18], '2024-03-15');
  assert.equal(rawRow[19], 'Estação legada.');
  assert.equal(rawRow[20], '2024-03-01T10:00:00.000Z');
  assert.equal(rawRow[21], '2026-12-10T12:00:00.000Z');
  assert.equal(sheet.getMaxColumns(), 29);
  assert.equal(sheet.validations.length, 5);
  assert.ok(sheet.validations.some((entry) => entry.column === 4 && entry.rule.values.includes('Vivo')));
  assert.ok(sheet.validations.some((entry) => entry.column === 6 && entry.rule.values.includes('Ativa')));
  assert.ok(sheet.validations.some((entry) => entry.column === 12 && entry.rule.values.includes('SP')));
  assert.ok(sheet.validations.some((entry) => entry.column === 16 && entry.rule.values.includes('Torre')));

  // A migração é idempotente: uma nova leitura não insere outra coluna.
  assert.equal(app.listarErbs().ok, true);
  assert.equal(sheet.getMaxColumns(), 29);
  assert.deepEqual(sheet.getRange(1, 1, 1, 22).getValues()[0], plain(app.ERB_HEADERS_));

  // O registro legado pode ser editado para receber o End ID.
  const updated = app.atualizarErb(
    'ERB-0001',
    validInput({ siteId: 'ERB Paulista', endId: 'END-LEGADO-01' })
  );
  assert.equal(updated.ok, true, JSON.stringify(updated.error));
  assert.equal(updated.data.siteId, 'ERB Paulista');
  assert.equal(updated.data.endId, 'END-LEGADO-01');
  assert.equal(app.listarErbs().data[0].endId, 'END-LEGADO-01');
});

test('migra a aba da versão imediatamente anterior (20 colunas) adicionando Detentora e ID Detentora', () => {
  const spreadsheet = new FakeSpreadsheet('anterior-123', 'Planilha 20 colunas');
  const sheet = spreadsheet.insertSheet('ERBs');
  const previousHeaders = [
    'id', 'siteId', 'endId', 'operadora', 'tecnologia', 'status', 'logradouro', 'numero',
    'cidade', 'uf', 'cep', 'latitude', 'longitude', 'tipoEstrutura', 'altura', 'bandas',
    'dataAtivacao', 'observacoes', 'criadoEm', 'atualizadoEm',
  ];
  const previousRow = [
    'ERB-0007', 'CWB-0007', 'END-0007', 'Claro', '4G LTE', 'Ativa', 'Rua XV de Novembro', '100',
    'Curitiba', 'PR', '80020-310', -25.428954, -49.267137, 'Torre', 38, '700 MHz, 1,8 GHz',
    '2021-05-10', 'Registro da versão anterior.', '2021-05-01T09:00:00.000Z', '2026-11-20T15:30:00.000Z',
  ];
  sheet.getRange(1, 1, 1, previousHeaders.length).setValues([previousHeaders]);
  sheet.getRange(2, 1, 1, previousRow.length).setValues([previousRow]);

  const app = createApp({ properties: { SPREADSHEET_ID: 'anterior-123' } });
  app.__state.spreadsheets.push(spreadsheet);

  const firstRead = app.listarErbs();
  assert.equal(firstRead.ok, true, JSON.stringify(firstRead.error));
  const migrated = firstRead.data[0];
  assert.equal(migrated.id, 'ERB-0007');
  assert.equal(migrated.siteId, 'CWB-0007');
  assert.equal(migrated.endId, 'END-0007');
  assert.equal(migrated.operadora, 'Claro');
  assert.equal(migrated.detentora, '');
  assert.equal(migrated.idDetentora, '');
  assert.equal(migrated.logradouro, 'Rua XV de Novembro');
  assert.equal(migrated.numero, '100');
  assert.equal(migrated.cidade, 'Curitiba');
  assert.equal(migrated.uf, 'PR');
  assert.equal(migrated.cep, '80020-310');
  assert.equal(migrated.latitude, -25.428954);
  assert.equal(migrated.longitude, -49.267137);
  assert.equal(migrated.tipoEstrutura, 'Torre');
  assert.equal(migrated.altura, 38);
  assert.equal(migrated.bandas, '700 MHz, 1,8 GHz');
  assert.equal(migrated.dataAtivacao, '2021-05-10');
  assert.equal(migrated.observacoes, 'Registro da versão anterior.');
  assert.equal(migrated.criadoEm, '2021-05-01T09:00:00.000Z');
  assert.equal(migrated.atualizadoEm, '2026-11-20T15:30:00.000Z');

  assert.deepEqual(sheet.getRange(1, 1, 1, 22).getValues()[0], plain(app.ERB_HEADERS_));
  const rawRow = sheet.getRange(2, 1, 1, 22).getValues()[0];
  assert.equal(rawRow[6], '');
  assert.equal(rawRow[7], '');
  assert.equal(rawRow[8], 'Rua XV de Novembro');
  assert.equal(rawRow[9], '100');
  assert.equal(rawRow[10], 'Curitiba');
  assert.equal(rawRow[11], 'PR');
  assert.equal(rawRow[12], '80020-310');
  assert.equal(rawRow[13], -25.428954);
  assert.equal(rawRow[14], -49.267137);
  assert.equal(rawRow[15], 'Torre');
  assert.equal(rawRow[16], 38);
  assert.equal(rawRow[17], '700 MHz, 1,8 GHz');
  assert.equal(rawRow[18], '2021-05-10');
  assert.equal(rawRow[19], 'Registro da versão anterior.');
  assert.equal(rawRow[20], '2021-05-01T09:00:00.000Z');
  assert.equal(rawRow[21], '2026-11-20T15:30:00.000Z');
  assert.equal(sheet.getMaxColumns(), 28);
  assert.equal(sheet.validations.length, 5);

  // Idempotência e possibilidade de preencher os novos campos pela edição.
  assert.equal(app.listarErbs().ok, true);
  assert.equal(sheet.getMaxColumns(), 28);
  const updated = app.atualizarErb(
    'ERB-0007',
    validInput({
      siteId: 'CWB-0007',
      endId: 'END-0007',
      detentora: 'IHS Towers',
      idDetentora: 'IHS-0007',
    })
  );
  assert.equal(updated.ok, true, JSON.stringify(updated.error));
  assert.equal(updated.data.detentora, 'IHS Towers');
  assert.equal(updated.data.idDetentora, 'IHS-0007');
  assert.equal(app.listarErbs().data[0].detentora, 'IHS Towers');
});

test('cria e atualiza Detentora e ID Detentora (opcionais) com normalização e limites', () => {
  const app = createApp();
  const created = app.criarErb(
    validInput({ detentora: '  IHS   Towers  ', idDetentora: ' IHS-0135 ' })
  );
  assert.equal(created.ok, true, JSON.stringify(created.error));
  assert.equal(created.data.detentora, 'IHS Towers');
  assert.equal(created.data.idDetentora, 'IHS-0135');

  const raw = getRawDataRows(app)[0];
  assert.equal(raw[6], 'IHS Towers');
  assert.equal(raw[7], 'IHS-0135');
  assert.equal(raw[8], 'Avenida Paulista');
  assert.equal(raw[11], 'SP');
  assert.equal(raw[12], '01310-100');
  assert.equal(typeof raw[13], 'number');
  assert.equal(typeof raw[16], 'number');

  const updated = app.atualizarErb(
    created.data.id,
    validInput({ detentora: 'American Tower', idDetentora: 'ATC-0135' })
  );
  assert.equal(updated.ok, true, JSON.stringify(updated.error));
  assert.equal(updated.data.detentora, 'American Tower');
  assert.equal(updated.data.idDetentora, 'ATC-0135');
  assert.equal(app.listarErbs().data[0].detentora, 'American Tower');
  assert.equal(app.listarErbs().data[0].idDetentora, 'ATC-0135');

  // Campos opcionais: vazio/espacos são aceitos e normalizados para ''.
  const blank = app.criarErb(validInput({ detentora: '   ', idDetentora: '' }));
  assert.equal(blank.ok, true, JSON.stringify(blank.error));
  assert.equal(blank.data.detentora, '');
  assert.equal(blank.data.idDetentora, '');

  // Limites de tamanho.
  const longOwner = app.criarErb(validInput({ detentora: 'x'.repeat(101) }));
  assert.equal(longOwner.ok, false);
  assert.equal(longOwner.error.code, 'VALIDATION_ERROR');
  assert.ok(longOwner.error.fields.detentora);

  const longOwnerId = app.criarErb(validInput({ idDetentora: 'x'.repeat(61) }));
  assert.equal(longOwnerId.ok, false);
  assert.equal(longOwnerId.error.code, 'VALIDATION_ERROR');
  assert.ok(longOwnerId.error.fields.idDetentora);

  // Limites exatos são aceitos.
  const exact = app.criarErb(
    validInput({ detentora: 'D'.repeat(100), idDetentora: 'I'.repeat(60) })
  );
  assert.equal(exact.ok, true, JSON.stringify(exact.error));
});

/* -------------------------------------------------------------------------- */
/* Configurações (operadoras, tecnologias e status)                           */
/* -------------------------------------------------------------------------- */

function getConfigSheet(app) {
  return app.__state.spreadsheets[0].getSheetByName('Configuracoes');
}

test('obterConfiguracoes cria a aba Configuracoes com as listas padrão', () => {
  const app = createApp();
  const response = app.obterConfiguracoes();

  assert.equal(response.ok, true, JSON.stringify(response.error));
  assert.deepEqual(plain(response.data), {
    ...plain(app.ERB_DEFAULT_OPTIONS_),
    uso: { operadora: {}, tecnologia: {}, status: {} },
  });

  const sheet = getConfigSheet(app);
  assert.ok(sheet);
  assert.equal(sheet.frozenRows, 1);
  assert.deepEqual(sheet.getRange(1, 1, 1, 3).getValues()[0], ['tipo', 'valor', 'criadoEm']);
  assert.equal(sheet.getLastRow(), 1 + 6 + 5 + 4);
  assert.equal(app.listarErbs().ok, true);
  assert.equal(app.__state.spreadsheets[0].getSheets().length, 2);
});

test('adicionarOpcao adiciona operadora, tecnologia e status e libera o uso nas ERBs', () => {
  const app = createApp();
  app.listarErbs();

  const addOperator = app.adicionarOpcao('operadora', '  Nextel   Brasil ');
  assert.equal(addOperator.ok, true, JSON.stringify(addOperator.error));
  assert.deepEqual(plain(addOperator.data.operadora), [
    'Vivo', 'Claro', 'TIM', 'Oi', 'Algar Telecom', 'Outra', 'Nextel Brasil',
  ]);
  assert.deepEqual(plain(addOperator.data.tecnologia), ['5G NR', '4G LTE', '3G UMTS', '2G GSM', 'NB-IoT']);

  const addTech = app.adicionarOpcao('tecnologia', '5G RedCap');
  assert.equal(addTech.ok, true, JSON.stringify(addTech.error));
  assert.ok(addTech.data.tecnologia.includes('5G RedCap'));

  const addStatus = app.adicionarOpcao('status', 'Em homologação');
  assert.equal(addStatus.ok, true, JSON.stringify(addStatus.error));
  assert.ok(addStatus.data.status.includes('Em homologação'));

  const options = app.obterConfiguracoes();
  assert.equal(options.ok, true);
  assert.deepEqual(plain(options.data), plain(addStatus.data));

  // A validação do servidor aceita as novas opções.
  const created = app.criarErb(
    validInput({
      siteId: 'SPO-0200',
      endId: 'END-0200',
      operadora: 'Nextel Brasil',
      tecnologia: '5G RedCap',
      status: 'Em homologação',
    })
  );
  assert.equal(created.ok, true, JSON.stringify(created.error));
  assert.equal(created.data.operadora, 'Nextel Brasil');
  assert.equal(created.data.tecnologia, '5G RedCap');
  assert.equal(created.data.status, 'Em homologação');
  assert.equal(app.listarErbs().data[0].operadora, 'Nextel Brasil');

  // A validação de lista da planilha ERBs foi atualizada para as três colunas.
  const erbSheet = getSheet(app);
  const lastValidationFor = (column) =>
    [...erbSheet.validations].reverse().find((entry) => entry.column === column);
  assert.ok(lastValidationFor(4).rule.values.includes('Nextel Brasil'));
  assert.ok(lastValidationFor(5).rule.values.includes('5G RedCap'));
  assert.ok(lastValidationFor(6).rule.values.includes('Em homologação'));

  // Status personalizado ganhou regra de formatação condicional (cor de fallback).
  assert.equal(erbSheet.conditionalFormatRules.length, 5);
  assert.ok(erbSheet.conditionalFormatRules.some((rule) => rule.text === 'Em homologação'));
});

test('adicionarOpcao rejeita duplicatas (sem caixa/acentos) e valores inválidos', () => {
  const app = createApp();
  app.listarErbs();
  const sheet = getConfigSheet(app);
  const rowsBefore = sheet.getLastRow();

  for (const [type, value] of [
    ['operadora', 'vivo'],
    ['operadora', '  VIVO  '],
    ['tecnologia', '5g nr'],
    ['status', 'em manutencao'],
    ['status', 'EM MANUTENÇÃO'],
  ]) {
    const response = app.adicionarOpcao(type, value);
    assert.equal(response.ok, false, `Esperava duplicata para ${type}/${value}`);
    assert.equal(response.error.code, 'DUPLICATE_OPTION');
    assert.ok(response.error.fields.valor);
  }

  for (const invalid of ['', '   ', 'x'.repeat(61), '5G, SA']) {
    const response = app.adicionarOpcao('tecnologia', invalid);
    assert.equal(response.ok, false, `Esperava valor inválido para ${JSON.stringify(invalid)}`);
    assert.equal(response.error.code, 'VALIDATION_ERROR');
    assert.ok(response.error.fields.valor);
  }

  const invalidType = app.adicionarOpcao('uf', 'SP');
  assert.equal(invalidType.ok, false);
  assert.equal(invalidType.error.code, 'VALIDATION_ERROR');
  assert.ok(invalidType.error.fields.tipo);

  assert.equal(sheet.getLastRow(), rowsBefore);
  assert.deepEqual(plain(app.obterConfiguracoes().data), {
    ...plain(app.ERB_DEFAULT_OPTIONS_),
    uso: { operadora: {}, tecnologia: {}, status: {} },
  });
});

test('removerOpcao remove opção não utilizada, atualiza validações e permite recadastrar', () => {
  const app = createApp();
  app.listarErbs();
  const sheet = getConfigSheet(app);
  const rowsBefore = sheet.getLastRow();

  const removed = app.removerOpcao('operadora', 'Oi');
  assert.equal(removed.ok, true, JSON.stringify(removed.error));
  assert.deepEqual(plain(removed.data.operadora), ['Vivo', 'Claro', 'TIM', 'Algar Telecom', 'Outra']);
  assert.equal(sheet.getLastRow(), rowsBefore - 1);

  const erbSheet = getSheet(app);
  const lastOperatorValidation = [...erbSheet.validations].reverse().find((entry) => entry.column === 4);
  assert.ok(!lastOperatorValidation.rule.values.includes('Oi'));
  assert.ok(lastOperatorValidation.rule.values.includes('Vivo'));

  // A opção removida deixa de ser aceita pelo servidor.
  const rejected = app.criarErb(validInput({ operadora: 'Oi' }));
  assert.equal(rejected.ok, false);
  assert.equal(rejected.error.code, 'VALIDATION_ERROR');
  assert.ok(rejected.error.fields.operadora);

  // Remover opção inexistente ou com tipo inválido.
  const missing = app.removerOpcao('operadora', 'Nextel');
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, 'NOT_FOUND');
  const invalidType = app.removerOpcao('tipoEstrutura', 'Torre');
  assert.equal(invalidType.ok, false);
  assert.equal(invalidType.error.code, 'VALIDATION_ERROR');

  // Status personalizado sem uso pode ser removido e sai da formatação condicional.
  app.adicionarOpcao('status', 'Em homologação');
  assert.ok(erbSheet.conditionalFormatRules.some((rule) => rule.text === 'Em homologação'));
  const removedStatus = app.removerOpcao('status', 'em homologacao');
  assert.equal(removedStatus.ok, true, JSON.stringify(removedStatus.error));
  assert.ok(!removedStatus.data.status.includes('Em homologação'));
  assert.ok(!erbSheet.conditionalFormatRules.some((rule) => rule.text === 'Em homologação'));

  // Recadastrar a operadora removida volta a permitir o uso.
  const readded = app.adicionarOpcao('operadora', 'Oi');
  assert.equal(readded.ok, true, JSON.stringify(readded.error));
  const created = app.criarErb(validInput({ operadora: 'Oi' }));
  assert.equal(created.ok, true, JSON.stringify(created.error));
  assert.equal(created.data.operadora, 'Oi');
});

test('removerOpcao bloqueia opções em uso por ERBs e libera após excluir a ERB', () => {
  const app = createApp();
  const created = app.criarErb(
    validInput({ operadora: 'Vivo', tecnologia: '5G NR', status: 'Ativa' })
  );
  assert.equal(created.ok, true);

  for (const [type, value, label] of [
    ['operadora', 'Vivo', 'Operadora'],
    ['tecnologia', '5G NR', 'Tecnologia'],
    ['status', 'Ativa', 'Status'],
  ]) {
    const response = app.removerOpcao(type, value);
    assert.equal(response.ok, false, `Esperava bloqueio para ${type}/${value}`);
    assert.equal(response.error.code, 'OPTION_IN_USE');
    assert.match(response.error.message, new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(response.error.message, /1 ERB utiliza/);
    assert.ok(response.error.fields.valor);
  }

  // Nada foi removido.
  const options = app.obterConfiguracoes().data;
  assert.ok(options.operadora.includes('Vivo'));
  assert.ok(options.tecnologia.includes('5G NR'));
  assert.ok(options.status.includes('Ativa'));

  // Com mais de uma ERB usando a opção, a mensagem usa o plural.
  app.criarErb(validInput({ siteId: 'SPO-0136', endId: 'END-0136', operadora: 'Vivo' }));
  const plural = app.removerOpcao('operadora', 'Vivo');
  assert.equal(plural.ok, false);
  assert.equal(plural.error.code, 'OPTION_IN_USE');
  assert.match(plural.error.message, /2 ERBs utilizam/);

  // Após excluir as ERBs que usam "Vivo", a remoção é permitida.
  app.excluirErb(created.data.id);
  app.excluirErb('ERB-0002');
  const removed = app.removerOpcao('operadora', 'Vivo');
  assert.equal(removed.ok, true, JSON.stringify(removed.error));
  assert.ok(!removed.data.operadora.includes('Vivo'));
});

test('removerOpcao não permite esvaziar uma lista', () => {
  const app = createApp();
  app.listarErbs();

  for (const value of ['Vivo', 'Claro', 'TIM', 'Oi', 'Algar Telecom']) {
    const response = app.removerOpcao('operadora', value);
    assert.equal(response.ok, true, `Falha ao remover ${value}: ${JSON.stringify(response.error)}`);
  }
  assert.deepEqual(plain(app.obterConfiguracoes().data.operadora), ['Outra']);

  const last = app.removerOpcao('operadora', 'Outra');
  assert.equal(last.ok, false);
  assert.equal(last.error.code, 'LAST_OPTION');
  assert.deepEqual(plain(app.obterConfiguracoes().data.operadora), ['Outra']);
});

test('opções personalizadas neutralizam fórmulas e são preservadas na leitura', () => {
  const app = createApp();
  app.listarErbs();

  const added = app.adicionarOpcao('operadora', '=1+1');
  assert.equal(added.ok, true, JSON.stringify(added.error));
  assert.ok(added.data.operadora.includes('=1+1'));

  const sheet = getConfigSheet(app);
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
  const raw = rows.find((row) => row[0] === 'operadora' && row[1] === "'=1+1");
  assert.ok(raw, 'O valor deveria estar neutralizado com apóstrofo na planilha');

  const created = app.criarErb(validInput({ operadora: '=1+1' }));
  assert.equal(created.ok, true, JSON.stringify(created.error));
  assert.equal(created.data.operadora, '=1+1');
  assert.ok(app.obterConfiguracoes().data.operadora.includes('=1+1'));

  // Remover e adicionar novamente não duplica o apóstrofo.
  assert.equal(app.removerOpcao('operadora', '=1+1').ok, false); // em uso
  assert.equal(app.excluirErb(created.data.id).ok, true);
  assert.equal(app.removerOpcao('operadora', '=1+1').ok, true);
  assert.equal(app.adicionarOpcao('operadora', '=1+1').ok, true);
  assert.ok(app.obterConfiguracoes().data.operadora.filter((value) => value === '=1+1').length === 1);
});

test('aba Configuracoes com cabeçalho inválido e dados retorna CONFIG_ERROR', () => {
  const spreadsheet = new FakeSpreadsheet('config-invalida', 'Planilha');
  const sheet = spreadsheet.insertSheet('Configuracoes');
  sheet.getRange(1, 1, 1, 3).setValues([['x', 'y', 'z']]);
  sheet.getRange(2, 1, 1, 3).setValues([['operadora', 'Vivo', '2026-01-01']]);

  const app = createApp({ properties: { SPREADSHEET_ID: 'config-invalida' } });
  app.__state.spreadsheets.push(spreadsheet);

  const response = app.obterConfiguracoes();
  assert.equal(response.ok, false);
  assert.equal(response.error.code, 'CONFIG_ERROR');
  assert.match(response.error.message, /Configuracoes/);
});

/* -------------------------------------------------------------------------- */
/* Importação em massa                                                        */
/* -------------------------------------------------------------------------- */

test('obterConfiguracoes retorna a contagem de uso calculada no servidor', () => {
  const app = createApp();
  app.criarErb(validInput({ siteId: 'SPO-0001', endId: 'END-0001', operadora: 'Vivo', tecnologia: '5G NR', status: 'Ativa' }));
  app.criarErb(validInput({ siteId: 'SPO-0002', endId: 'END-0002', operadora: 'Vivo', tecnologia: '4G LTE', status: 'Ativa' }));
  app.criarErb(validInput({ siteId: 'SPO-0003', endId: 'END-0003', operadora: 'Claro', tecnologia: '5G NR', status: 'Planejada' }));

  const first = app.obterConfiguracoes();
  assert.equal(first.ok, true, JSON.stringify(first.error));
  assert.deepEqual(plain(first.data.uso), {
    operadora: { Vivo: 2, Claro: 1 },
    tecnologia: { '5G NR': 2, '4G LTE': 1 },
    status: { Ativa: 2, Planejada: 1 },
  });

  // Após excluir, a contagem reflete apenas as ERBs existentes.
  assert.equal(app.excluirErb('ERB-0001').ok, true);
  assert.deepEqual(plain(app.obterConfiguracoes().data.uso), {
    operadora: { Vivo: 1, Claro: 1 },
    tecnologia: { '4G LTE': 1, '5G NR': 1 },
    status: { Ativa: 1, Planejada: 1 },
  });

  // Adicionar/remover opções também devolve o uso atualizado.
  const added = app.adicionarOpcao('operadora', 'Nextel Brasil');
  assert.equal(added.ok, true, JSON.stringify(added.error));
  assert.deepEqual(plain(added.data.uso.operadora), { Vivo: 1, Claro: 1 });
  const removed = app.removerOpcao('tecnologia', '5G NR');
  assert.equal(removed.ok, false);
  assert.equal(removed.error.code, 'OPTION_IN_USE');
});

test('consultarErbs pagina, filtra, ordena e resume no servidor sem devolver todos os registros', () => {
  const app = createApp();
  const cities = ['São Paulo', 'Campinas', 'Curitiba', 'Rio de Janeiro', 'Belo Horizonte'];
  for (let i = 1; i <= 23; i += 1) {
    const created = app.criarErb(
      validInput({
        siteId: `SITE-${String(i).padStart(3, '0')}`,
        endId: `END-${String(i).padStart(3, '0')}`,
        operadora: i % 3 === 0 ? 'Claro' : 'Vivo',
        tecnologia: i % 2 === 0 ? '4G LTE' : '5G NR',
        status: i % 4 === 0 ? 'Planejada' : 'Ativa',
        detentora: i % 2 === 0 ? 'IHS Towers' : 'American Tower',
        idDetentora: `ID-${String(i).padStart(4, '0')}`,
        cidade: cities[i % cities.length],
        uf: i % 2 === 0 ? 'PR' : 'SP',
        dataAtivacao: '2024-03-15',
      })
    );
    assert.equal(created.ok, true, JSON.stringify(created.error));
  }

  const firstPage = app.consultarErbs({ pagina: 1, tamanhoPagina: 10 });
  assert.equal(firstPage.ok, true, JSON.stringify(firstPage.error));
  assert.equal(firstPage.data.registros.length, 10);
  assert.deepEqual(plain(firstPage.data.paginacao), {
    pagina: 1,
    tamanhoPagina: 10,
    totalItens: 23,
    totalPaginas: 3,
  });
  assert.deepEqual(plain(firstPage.data.resumo), {
    total: 23,
    ativas: 18,
    emManutencao: 0,
    inativas: 0,
    planejadas: 5,
    percentualAtivas: 78,
    percentualManutencao: 0,
  });

  const thirdPage = app.consultarErbs({ pagina: 3, tamanhoPagina: 10 });
  assert.equal(thirdPage.data.registros.length, 3);
  assert.equal(thirdPage.data.paginacao.pagina, 3);

  // Página acima do total é ajustada para a última página disponível.
  const clamped = app.consultarErbs({ pagina: 99, tamanhoPagina: 20 });
  assert.equal(clamped.data.paginacao.pagina, 2);
  assert.equal(clamped.data.paginacao.totalPaginas, 2);
  assert.equal(clamped.data.registros.length, 3);

  // Busca sem acento/caixa e filtros combinados.
  const campinas = app.consultarErbs({ busca: 'campinas', pagina: 1, tamanhoPagina: 20 });
  assert.ok(campinas.data.registros.length > 0);
  assert.ok(campinas.data.registros.every((record) => record.cidade === 'Campinas'));
  assert.equal(campinas.data.paginacao.totalItens, campinas.data.registros.length);
  assert.equal(campinas.data.resumo.total, 23);

  const ownerSearch = app.consultarErbs({ busca: 'id-0002', pagina: 1, tamanhoPagina: 10 });
  assert.equal(ownerSearch.data.paginacao.totalItens, 1);
  assert.equal(ownerSearch.data.registros[0].siteId, 'SITE-002');

  const filtered = app.consultarErbs({
    status: 'Planejada',
    operadora: 'Claro',
    uf: 'PR',
    pagina: 1,
    tamanhoPagina: 10,
  });
  assert.ok(filtered.data.paginacao.totalItens > 0);
  assert.ok(
    filtered.data.registros.every(
      (record) => record.status === 'Planejada' && record.operadora === 'Claro' && record.uf === 'PR'
    )
  );

  // Ordenação no servidor por Site ID ASC/DESC e fallback seguro de chave.
  const asc = app.consultarErbs({
    ordenarPor: 'siteId',
    direcao: 'ASC',
    pagina: 1,
    tamanhoPagina: 10,
  });
  const desc = app.consultarErbs({
    ordenarPor: 'siteId',
    direcao: 'DESC',
    pagina: 1,
    tamanhoPagina: 10,
  });
  assert.deepEqual(
    plain(asc.data.registros.map((record) => record.siteId)),
    ['SITE-001', 'SITE-002', 'SITE-003', 'SITE-004', 'SITE-005',
     'SITE-006', 'SITE-007', 'SITE-008', 'SITE-009', 'SITE-010']
  );
  assert.deepEqual(
    plain(desc.data.registros.map((record) => record.siteId)),
    ['SITE-023', 'SITE-022', 'SITE-021', 'SITE-020', 'SITE-019',
     'SITE-018', 'SITE-017', 'SITE-016', 'SITE-015', 'SITE-014']
  );
  const safeFallback = app.consultarErbs({
    ordenarPor: 'campoInexistente',
    direcao: 'ASC',
    pagina: 1,
    tamanhoPagina: 10,
  });
  assert.equal(safeFallback.ok, true, JSON.stringify(safeFallback.error));
  assert.equal(safeFallback.data.paginacao.totalItens, 23);

  // Tamanho de página inválido usa o padrão de 10 e página inválida usa 1.
  const defaults = app.consultarErbs({ pagina: -5, tamanhoPagina: 999 });
  assert.equal(defaults.data.paginacao.pagina, 1);
  assert.equal(defaults.data.paginacao.tamanhoPagina, 10);
});

test('comentários são persistidos por ERB na aba Comentarios com validação e neutralização de fórmulas', () => {
  const app = createApp();
  const first = app.criarErb(validInput({ siteId: 'SPO-0001', endId: 'END-0001' }));
  const second = app.criarErb(validInput({ siteId: 'SPO-0002', endId: 'END-0002' }));
  assert.equal(first.ok, true, JSON.stringify(first.error));
  assert.equal(second.ok, true, JSON.stringify(second.error));

  const initial = app.listarComentarios(first.data.id);
  assert.equal(initial.ok, true, JSON.stringify(initial.error));
  assert.deepEqual(plain(initial.data), []);

  const sheet = app.__state.spreadsheets[0].getSheetByName('Comentarios');
  assert.ok(sheet, 'A aba Comentarios deve existir após a primeira consulta');
  assert.deepEqual(sheet.getRange(1, 1, 1, 5).getValues()[0], plain(app.ERB_COMMENT_HEADERS_));
  assert.equal(sheet.frozenRows, 1);

  const added = app.adicionarComentario(first.data.id, '  Primeira linha\r\nSegunda linha  ');
  assert.equal(added.ok, true, JSON.stringify(added.error));
  assert.equal(added.data.id, 'COM-0001');
  assert.equal(added.data.erbId, first.data.id);
  assert.equal(added.data.autor, 'teste@aflengenharia.com');
  assert.equal(added.data.texto, 'Primeira linha\nSegunda linha');
  assert.match(added.data.criadoEm, /^\d{4}-\d{2}-\d{2}T/);

  const dangerous = app.adicionarComentario(
    first.data.id,
    '=HYPERLINK("https://example.com","clique")'
  );
  assert.equal(dangerous.ok, true, JSON.stringify(dangerous.error));
  assert.equal(dangerous.data.id, 'COM-0002');

  const raw = sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues();
  assert.equal(raw[0][0], 'COM-0001');
  assert.equal(raw[0][1], first.data.id);
  assert.equal(raw[0][2], 'teste@aflengenharia.com');
  assert.equal(raw[0][3], 'Primeira linha\nSegunda linha');
  assert.equal(raw[1][3], "'=HYPERLINK(\"https://example.com\",\"clique\")");

  // Os comentários são isolados por ERB e ordenados do mais recente para o mais antigo.
  assert.deepEqual(plain(app.listarComentarios(second.data.id).data), []);
  assert.equal(app.adicionarComentario(second.data.id, 'Comentário da segunda ERB').ok, true);
  const firstList = app.listarComentarios(first.data.id);
  assert.equal(firstList.ok, true, JSON.stringify(firstList.error));
  assert.deepEqual(plain(firstList.data.map((comment) => comment.id)), ['COM-0002', 'COM-0001']);
  assert.equal(firstList.data[0].texto, '=HYPERLINK("https://example.com","clique")');
  assert.equal(firstList.data[1].texto, 'Primeira linha\nSegunda linha');
  assert.equal(app.listarComentarios(second.data.id).data.length, 1);

  // Validação de texto vazio, tamanho e ERB inexistente.
  const empty = app.adicionarComentario(first.data.id, '   \n  ');
  assert.equal(empty.ok, false);
  assert.equal(empty.error.code, 'VALIDATION_ERROR');
  assert.ok(empty.error.fields.texto);

  const tooLong = app.adicionarComentario(first.data.id, 'x'.repeat(1001));
  assert.equal(tooLong.ok, false);
  assert.equal(tooLong.error.code, 'VALIDATION_ERROR');
  assert.ok(tooLong.error.fields.texto);

  const exact = app.adicionarComentario(first.data.id, 'y'.repeat(1000));
  assert.equal(exact.ok, true, JSON.stringify(exact.error));
  assert.equal(exact.data.texto.length, 1000);

  const missingList = app.listarComentarios('ERB-9999');
  assert.equal(missingList.ok, false);
  assert.equal(missingList.error.code, 'NOT_FOUND');
  const missingAdd = app.adicionarComentario('ERB-9999', 'Comentário');
  assert.equal(missingAdd.ok, false);
  assert.equal(missingAdd.error.code, 'NOT_FOUND');

  // Após excluir a ERB, os comentários dela não ficam acessíveis.
  assert.equal(app.excluirErb(second.data.id).ok, true);
  const afterDelete = app.listarComentarios(second.data.id);
  assert.equal(afterDelete.ok, false);
  assert.equal(afterDelete.error.code, 'NOT_FOUND');
});

test('importarErbs grava linhas válidas em bloco, gera IDs sequenciais e reporta erros por linha', () => {
  const app = createApp();
  const existing = app.criarErb(validInput({ siteId: 'SPO-0001', endId: 'END-0001' })).data;
  assert.equal(existing.id, 'ERB-0001');
  assert.equal(app.adicionarOpcao('operadora', 'Nextel Brasil').ok, true);

  const response = app.importarErbs([
    {
      linha: 2,
      dados: validInput({
        siteId: 'IMP-0001',
        endId: 'END-1001',
        operadora: 'Nextel Brasil',
        detentora: 'IHS Towers',
        idDetentora: 'IHS-9001',
      }),
    },
    {
      linha: 3,
      dados: validInput({ siteId: 'IMP-0002', endId: 'END-1002', tecnologia: '4G LTE' }),
    },
    {
      linha: 4,
      dados: validInput({
        siteId: '',
        endId: '',
        latitude: '95',
        longitude: 'abc',
        status: 'Inexistente',
      }),
    },
    {
      linha: 5,
      dados: validInput({
        siteId: 'IMP-0003',
        endId: 'END-1003',
        dataAtivacao: '2024-02-29',
        bandas: '700 MHz, 3,5 GHz',
      }),
    },
  ]);

  assert.equal(response.ok, true, JSON.stringify(response.error));
  assert.equal(response.data.registros.length, 3);
  assert.deepEqual(
    plain(response.data.registros.map((record) => record.id)),
    ['ERB-0002', 'ERB-0003', 'ERB-0004']
  );
  assert.deepEqual(
    plain(response.data.registros.map((record) => record.siteId)),
    ['IMP-0001', 'IMP-0002', 'IMP-0003']
  );
  assert.equal(response.data.registros[0].operadora, 'Nextel Brasil');
  assert.equal(response.data.registros[0].detentora, 'IHS Towers');
  assert.equal(response.data.registros[0].idDetentora, 'IHS-9001');
  assert.equal(response.data.registros[1].tecnologia, '4G LTE');
  assert.equal(response.data.registros[2].dataAtivacao, '2024-02-29');

  assert.equal(response.data.erros.length, 1);
  const error = response.data.erros[0];
  assert.equal(error.linha, 4);
  assert.equal(error.siteId, '');
  assert.equal(error.endId, '');
  assert.equal(error.mensagem, 'Verifique os campos destacados e tente novamente.');
  for (const field of ['siteId', 'endId', 'latitude', 'longitude', 'status']) {
    assert.ok(error.campos[field], `Esperava erro em ${field}`);
  }

  // Apenas as linhas válidas foram gravadas (1 existente + 3 importadas).
  const rows = getRawDataRows(app);
  assert.equal(rows.length, 4);
  assert.deepEqual(plain(rows.map((row) => row[0])), ['ERB-0001', 'ERB-0002', 'ERB-0003', 'ERB-0004']);
  assert.deepEqual(plain(rows.map((row) => row[1])), ['SPO-0001', 'IMP-0001', 'IMP-0002', 'IMP-0003']);
  assert.equal(rows[1][6], 'IHS Towers');
  assert.equal(rows[1][7], 'IHS-9001');
  assert.equal(rows[1][8], 'Avenida Paulista');
  assert.equal(rows[1][12], '01310-100');

  const list = app.listarErbs();
  assert.equal(list.ok, true);
  assert.deepEqual(plain(list.data.map((record) => record.id)), ['ERB-0001', 'ERB-0002', 'ERB-0003', 'ERB-0004']);

  // O contador continua a sequência após o lote.
  const next = app.criarErb(validInput({ siteId: 'SPO-0005', endId: 'END-0005' }));
  assert.equal(next.ok, true, JSON.stringify(next.error));
  assert.equal(next.data.id, 'ERB-0005');
});

test('importarErbs valida o formato do lote, aplica o limite de 50 linhas e aceita lote vazio', () => {
  const app = createApp();
  app.listarErbs();

  for (const invalid of ['texto', null, { linha: 2, dados: validInput() }]) {
    const response = app.importarErbs(invalid);
    assert.equal(response.ok, false);
    assert.equal(response.error.code, 'VALIDATION_ERROR');
    assert.ok(response.error.fields._form);
  }

  const empty = app.importarErbs([]);
  assert.equal(empty.ok, true);
  assert.deepEqual(plain(empty.data), { registros: [], erros: [] });
  assert.equal(getRawDataRows(app).length, 0);

  const fifty = Array.from({ length: 50 }, (_, index) => ({
    linha: index + 70,
    dados: validInput({
      siteId: `BULK-${String(index + 1).padStart(3, '0')}`,
      endId: `END-B-${String(index + 1).padStart(3, '0')}`,
    }),
  }));
  const atLimit = app.importarErbs(fifty);
  assert.equal(atLimit.ok, true, JSON.stringify(atLimit.error));
  assert.equal(atLimit.data.registros.length, 50);
  assert.equal(atLimit.data.erros.length, 0);
  assert.equal(atLimit.data.registros[0].id, 'ERB-0001');
  assert.equal(atLimit.data.registros[49].id, 'ERB-0050');
  assert.equal(getRawDataRows(app).length, 50);

  const overLimit = app.importarErbs([
    ...fifty,
    { linha: 999, dados: validInput({ siteId: 'BULK-051', endId: 'END-B-051' }) },
  ]);
  assert.equal(overLimit.ok, false);
  assert.equal(overLimit.error.code, 'VALIDATION_ERROR');
  assert.match(overLimit.error.message, /limite de 50 linhas/);
  assert.equal(getRawDataRows(app).length, 50);

  const next = app.criarErb(validInput({ siteId: 'BULK-051', endId: 'END-B-051' }));
  assert.equal(next.ok, true, JSON.stringify(next.error));
  assert.equal(next.data.id, 'ERB-0051');
});

test('importarErbs amplia a aba quando necessário e neutraliza fórmulas', () => {
  const app = createApp();
  app.listarErbs();
  const sheet = getSheet(app);
  sheet.maxRows = 2;

  const response = app.importarErbs([
    { linha: 2, dados: validInput({ siteId: '=1+1', endId: '@END', logradouro: '+Rua A' }) },
    { linha: 3, dados: validInput({ siteId: 'IMP-0002', endId: 'END-0002' }) },
    { linha: 4, dados: validInput({ siteId: 'IMP-0003', endId: 'END-0003' }) },
    { linha: 5, dados: validInput({ siteId: 'IMP-0004', endId: 'END-0004' }) },
    { linha: 6, dados: validInput({ siteId: 'IMP-0005', endId: 'END-0005' }) },
  ]);

  assert.equal(response.ok, true, JSON.stringify(response.error));
  assert.equal(response.data.registros.length, 5);
  assert.equal(sheet.getMaxRows(), 102);

  const raw = getRawDataRows(app);
  assert.equal(raw.length, 5);
  assert.equal(raw[0][1], "'=1+1");
  assert.equal(raw[0][2], "'@END");
  assert.equal(raw[0][8], "'+Rua A");
  assert.equal(raw[4][1], 'IMP-0005');

  const loaded = app.listarErbs().data;
  assert.equal(loaded.length, 5);
  assert.equal(loaded[0].siteId, '=1+1');
  assert.equal(loaded[0].endId, '@END');
  assert.equal(loaded[0].logradouro, '+Rua A');
});
