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
        whenTextEqualTo() {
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
    nome: 'ERB Paulista',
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
  return sheet.getRange(2, 1, lastRow - 1, 19).getValues();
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
  assert.deepEqual(sheet.getRange(1, 1, 1, 19).getValues()[0], plain(app.ERB_HEADERS_));

  // A planilha padrão criada pelo SpreadsheetApp foi renomeada, não duplicada.
  assert.equal(spreadsheet.getSheets().length, 1);
  assert.equal(sheet.validations.length, 5);
  assert.deepEqual(sheet.conditionalFormatRules.length, 4);

  // Chamadas seguintes reutilizam a mesma planilha.
  app.listarErbs();
  assert.equal(app.__state.spreadsheets.length, 1);
});

test('criarErb valida, normaliza e persiste a ERB na planilha', () => {
  const app = createApp();
  const response = app.criarErb(validInput());

  assert.equal(response.ok, true, JSON.stringify(response.error));
  const record = response.data;
  assert.equal(record.id, 'ERB-0001');
  assert.equal(record.nome, 'ERB Paulista');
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
  assert.equal(rows[0][9], '01310-100');
  assert.equal(typeof rows[0][10], 'number');
  assert.equal(rows[0][10], -23.5614);
  assert.equal(typeof rows[0][13], 'number');
  assert.equal(rows[0][13], 42.5);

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
  assert.equal(rows[0][9], '');
  assert.equal(rows[0][13], '');
});

test('criarErb retorna erros por campo sem gravar dados inválidos', () => {
  const app = createApp();
  const response = app.criarErb({
    nome: '',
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
    [{ nome: 'x'.repeat(101) }, 'nome'],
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
      nome: 'ERB Paulista — Setor Sul',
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
  assert.equal(updated.nome, 'ERB Paulista — Setor Sul');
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
  assert.equal(getRawDataRows(app)[0][1], 'ERB Paulista — Setor Sul');

  const missing = app.atualizarErb('ERB-9999', validInput());
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, 'NOT_FOUND');

  const invalid = app.atualizarErb(created.id, validInput({ nome: '' }));
  assert.equal(invalid.ok, false);
  assert.equal(invalid.error.code, 'VALIDATION_ERROR');
  assert.ok(invalid.error.fields.nome);

  const noId = app.atualizarErb('', validInput());
  assert.equal(noId.ok, false);
  assert.equal(noId.error.code, 'VALIDATION_ERROR');
  assert.ok(noId.error.fields.id);
});

test('excluirErb remove a linha e o contador de códigos não reutiliza IDs', () => {
  const app = createApp();
  const first = app.criarErb(validInput({ nome: 'Primeira' })).data;
  const second = app.criarErb(validInput({ nome: 'Segunda' })).data;
  const third = app.criarErb(validInput({ nome: 'Terceira' })).data;
  assert.deepEqual([first.id, second.id, third.id], ['ERB-0001', 'ERB-0002', 'ERB-0003']);

  const deleted = app.excluirErb(second.id);
  assert.equal(deleted.ok, true);
  assert.deepEqual(plain(deleted.data), { id: 'ERB-0002' });

  const list = app.listarErbs();
  assert.deepEqual(plain(list.data.map((item) => item.id)), ['ERB-0001', 'ERB-0003']);
  assert.deepEqual(plain(list.data.map((item) => item.nome)), ['Primeira', 'Terceira']);

  const missing = app.excluirErb(second.id);
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, 'NOT_FOUND');

  // Mesmo excluindo a última ERB, o próximo código é novo.
  app.excluirErb(third.id);
  const fourth = app.criarErb(validInput({ nome: 'Quarta' })).data;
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
  app.criarErb(validInput({ nome: 'Primeira' }));
  app.criarErb(validInput({ nome: 'Segunda' }));
  const sheet = getSheet(app);
  sheet.maxRows = 2;

  const third = app.criarErb(validInput({ nome: 'Terceira' }));
  assert.equal(third.ok, true, JSON.stringify(third.error));
  assert.equal(sheet.getMaxRows(), 102);
  assert.equal(app.listarErbs().data.length, 3);

  const formats = sheet.numberFormats.filter((entry) => entry.row === 3 && entry.numRows === 100);
  assert.equal(formats.length, 16);
  assert.ok(formats.every((entry) => entry.format === '@'));
});

test('conteúdo interpretável como fórmula é neutralizado na planilha e preservado na API', () => {
  const app = createApp();
  const dangerous = validInput({
    nome: '=SUM(1,2)',
    logradouro: '+Rua das Palmeiras',
    numero: '@cmd',
    bandas: '-700 MHz',
    observacoes: '=HYPERLINK("https://example.com","clique")',
  });

  const created = app.criarErb(dangerous);
  assert.equal(created.ok, true, JSON.stringify(created.error));

  const raw = getRawDataRows(app)[0];
  assert.equal(raw[1], "'=SUM(1,2)");
  assert.equal(raw[5], "'+Rua das Palmeiras");
  assert.equal(raw[6], "'@cmd");
  assert.equal(raw[14], "'-700 MHz");
  assert.equal(raw[16], "'=HYPERLINK(\"https://example.com\",\"clique\")");

  const loaded = app.listarErbs().data[0];
  assert.equal(loaded.nome, '=SUM(1,2)');
  assert.equal(loaded.logradouro, '+Rua das Palmeiras');
  assert.equal(loaded.numero, '@cmd');
  assert.equal(loaded.bandas, '-700 MHz');
  assert.equal(loaded.observacoes, '=HYPERLINK("https://example.com","clique")');

  // Atualizar com os dados retornados não deve duplicar o apóstrofo.
  const updated = app.atualizarErb(created.data.id, { ...loaded, status: 'Inativa' });
  assert.equal(updated.ok, true, JSON.stringify(updated.error));
  assert.equal(updated.data.nome, '=SUM(1,2)');
  assert.equal(getRawDataRows(app)[0][1], "'=SUM(1,2)");
  assert.equal(app.listarErbs().data[0].nome, '=SUM(1,2)');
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
  sheet.getRange(1, 3).setValues([['operadora_renomeada']]);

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
  assert.deepEqual(sheet.getRange(1, 1, 1, 19).getValues()[0], plain(app.ERB_HEADERS_));
  assert.equal(sheet.getRange(1, 3).getValues()[0][0], 'operadora');
});
