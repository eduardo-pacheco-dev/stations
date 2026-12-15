import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { DEFAULT_ERB_CONFIG } from '../constants';
import type { ErbFormValues, ErbImportRowError } from '../types';
import {
  IMPORT_COLUMNS,
  ImportFileError,
  buildImportErrorReportCsv,
  createTemplateCsv,
  createTemplateXlsx,
  describeImportError,
  normalizeImportRow,
  parseImportFile,
  prepareImportRows,
} from './import';

const HEADERS = IMPORT_COLUMNS.map((column) => column.label);

function makeForm(overrides: Partial<ErbFormValues> = {}): ErbFormValues {
  return {
    siteId: 'SPO-0135',
    endId: 'END-0135',
    operadora: 'Vivo',
    tecnologia: '5G NR',
    status: 'Ativa',
    detentora: '',
    idDetentora: '',
    logradouro: 'Avenida Paulista',
    numero: '1578',
    cidade: 'São Paulo',
    uf: 'SP',
    cep: '01310-100',
    latitude: '-23,5505',
    longitude: '-46,6333',
    tipoEstrutura: 'Rooftop',
    altura: '42',
    bandas: '700 MHz',
    dataAtivacao: '2024-03-15',
    observacoes: '',
    ...overrides,
  };
}

function csvFile(lines: string[], name = 'erbs.csv'): File {
  return new File([`\uFEFF${lines.join('\r\n')}\r\n`], name, { type: 'text/csv' });
}

async function expectImportFileError(promise: Promise<unknown>, pattern: RegExp) {
  await expect(promise).rejects.toBeInstanceOf(ImportFileError);
  await expect(promise).rejects.toThrow(pattern);
}

describe('parseImportFile — CSV', () => {
  it('lê CSV com ponto e vírgula, acentos, quebras de linha e linhas em branco', async () => {
    const header = HEADERS.join(';');
    const row1 = [
      'SPO-0135', 'END-0135', 'Vivo', '5G NR', 'Ativa', '', '', 'Avenida Paulista', '1578',
      'São Paulo', 'SP', '01310-100', '-23,5505', '-46,6333', 'Rooftop', '42',
      '700 MHz, 3,5 GHz', '15/03/2024', '"Linha 1\nLinha 2"',
    ].join(';');
    const row2 = [
      'CPS-0001', 'END-0001', 'Claro', '4G LTE', 'Inativa', '', '', 'Rua A', '10', 'Campinas',
      'SP', '', '-22,9', '-47,06', 'Torre', '', '', '', '',
    ].join(';');

    const parsed = await parseImportFile(csvFile([header, row1, ';'.repeat(16), row2]));

    expect(parsed.fileName).toBe('erbs.csv');
    expect(parsed.headerRowNumber).toBe(1);
    expect(parsed.totalRows).toBe(2);
    expect(parsed.ignoredHeaders).toEqual([]);
    expect(parsed.columnsFound).toHaveLength(19);
    expect(parsed.rows.map((row) => row.linha)).toEqual([2, 4]);
    expect(parsed.rows[0].dados).toMatchObject({
      siteId: 'SPO-0135',
      endId: 'END-0135',
      operadora: 'Vivo',
      cidade: 'São Paulo',
      cep: '01310-100',
      latitude: '-23,5505',
      longitude: '-46,6333',
      tipoEstrutura: 'Rooftop',
      dataAtivacao: '15/03/2024',
      observacoes: 'Linha 1\nLinha 2',
    });
    expect(parsed.rows[1].dados.siteId).toBe('CPS-0001');
    expect(parsed.rows[1].dados.cep).toBe('');
  });

  it('aceita vírgula como delimitador e cabeçalhos alternativos (sem acento/caixa)', async () => {
    const csv = [
      'site_id,end_id,operadora,tecnologia,status,logradouro,cidade,uf,latitude,longitude,tipo_estrutura',
      'SPO-1,END-1,Vivo,5G NR,Ativa,Rua A,São Paulo,SP,-23.5,-46.6,Torre',
    ].join('\n');

    const parsed = await parseImportFile(csvFile(csv.split('\n'), 'alt.csv'));

    expect(parsed.totalRows).toBe(1);
    expect(parsed.rows[0].dados.numero).toBe('');
    expect(parsed.rows[0].dados.altura).toBe('');
    expect(parsed.rows[0].dados.siteId).toBe('SPO-1');
  });

  it('encontra o cabeçalho abaixo de linhas de título e lista colunas ignoradas', async () => {
    const header = [...HEADERS, 'Coluna extra'].join(';');
    const row = [
      'SPO-1', 'END-1', 'Vivo', '5G NR', 'Ativa', '', '', 'Rua A', '', 'São Paulo', 'SP', '',
      '-23,5', '-46,6', 'Torre', '', '', '', '', 'ignorar',
    ].join(';');

    const parsed = await parseImportFile(csvFile(['Relatório de ERBs', '', header, row]));

    expect(parsed.headerRowNumber).toBe(3);
    expect(parsed.rows[0].linha).toBe(4);
    expect(parsed.ignoredHeaders).toEqual(['Coluna extra']);
    expect(parsed.columnsFound).toHaveLength(19);
  });

  it('decodifica CSV em Windows-1252 quando não é UTF-8 válido', async () => {
    const header = HEADERS.join(';');
    const row = [
      'SPO-1', 'END-1', 'Vivo', '5G NR', 'Ativa', '', '', 'Rua A', '', 'São Paulo', 'SP', '',
      '-23,5', '-46,6', 'Torre', '', '', '', '',
    ].join(';');
    const text = `${header}\r\n${row}\r\n`;
    // "São" em Windows-1252: S + 0xE3 + o.
    const bytes = Uint8Array.from(Array.from(text, (char) => char.charCodeAt(0)));
    const file = new File([bytes], 'latin1.csv', { type: 'text/csv' });

    const parsed = await parseImportFile(file);
    expect(parsed.rows[0].dados.cidade).toBe('São Paulo');
  });

  it('rejeita colunas obrigatórias ausentes, cabeçalho duplicado e ausência de dados', async () => {
    await expectImportFileError(
      parseImportFile(csvFile(['Site ID;End ID', 'SPO-1;END-1'])),
      /Colunas obrigatórias ausentes: Operadora, Tecnologia, Status/
    );

    const duplicated = ['Site ID', ...HEADERS.slice(1), 'Site ID'].join(';');
    const row = new Array(20).fill('x').join(';');
    await expectImportFileError(
      parseImportFile(csvFile([duplicated, row])),
      /aparece mais de uma vez/
    );

    await expectImportFileError(
      parseImportFile(csvFile([HEADERS.join(';'), ';'.repeat(16)])),
      /não contém linhas de dados/
    );

    await expectImportFileError(
      parseImportFile(csvFile(['coluna a;coluna b', '1;2'])),
      /Não foi possível identificar o cabeçalho/
    );
  });

  it('rejeita arquivo vazio, formato não suportado, arquivo grande e acima de 1000 linhas', async () => {
    await expectImportFileError(
      parseImportFile(new File([''], 'vazio.csv')),
      /está vazio/
    );
    await expectImportFileError(
      parseImportFile(new File(['x'], 'erbs.pdf')),
      /Formato de arquivo não suportado/
    );

    const big = new File(['x'.repeat(5 * 1024 * 1024 + 1)], 'grande.csv');
    await expectImportFileError(parseImportFile(big), /excede o limite de 5 MB/);

    const header = HEADERS.join(';');
    const row = [
      'SPO-1', 'END-1', 'Vivo', '5G NR', 'Ativa', '', '', 'Rua A', '', 'São Paulo', 'SP', '',
      '-23,5', '-46,6', 'Torre', '', '', '', '',
    ].join(';');
    const lines = [header, ...Array.from({ length: 1001 }, () => row)];
    await expectImportFileError(
      parseImportFile(csvFile(lines, 'grande.csv')),
      /limite por importação é de 1000 linhas/
    );
  });
});

describe('parseImportFile — Excel (.xlsx)', () => {
  it('lê datas do Excel, números e CEP sem zero à esquerda', async () => {
    const data = [
      HEADERS,
      [
        'SPO-1', 'END-1', 'Vivo', '5G NR', 'Ativa', '', '', 'Rua A', '10', 'São Paulo', 'SP',
        1310100, -23.5505, -46.6333, 'Torre', 42, '', '', '',
      ],
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(data);
    const dateColumn = XLSX.utils.encode_col(HEADERS.indexOf('Data de ativação'));
    worksheet[`${dateColumn}2`] = { t: 'n', v: 45366, z: 'yyyy-mm-dd' };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'ERBs');
    const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const file = new File([bytes], 'erbs.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const parsed = await parseImportFile(file);

    expect(parsed.totalRows).toBe(1);
    expect(parsed.rows[0].linha).toBe(2);
    expect(parsed.rows[0].dados).toMatchObject({
      siteId: 'SPO-1',
      cep: '1310100',
      latitude: '-23.5505',
      longitude: '-46.6333',
      altura: '42',
      dataAtivacao: '2024-03-15',
    });

    const prepared = prepareImportRows(parsed.rows, DEFAULT_ERB_CONFIG);
    expect(prepared.errors).toEqual([]);
    expect(prepared.valid[0].input).toMatchObject({
      cep: '01310-100',
      latitude: -23.5505,
      longitude: -46.6333,
      altura: 42,
      dataAtivacao: '2024-03-15',
    });
  });

  it('dá preferência à aba chamada ERBs quando o arquivo tem outras abas', async () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Outra coisa']]), 'Resumo');
    const row = [
      'SPO-1', 'END-1', 'Vivo', '5G NR', 'Ativa', '', '', 'Rua A', '', 'São Paulo', 'SP', '',
      '-23,5', '-46,6', 'Torre', '', '', '', '',
    ];
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([HEADERS, row]),
      'ERBs'
    );
    const bytes = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const parsed = await parseImportFile(new File([bytes], 'abas.xlsx'));
    expect(parsed.rows[0].dados.siteId).toBe('SPO-1');
  });
});

describe('normalização, validação e relatório', () => {
  it('normaliza opções por chave, CEP, data brasileira, altura com unidade e coordenadas DMS', () => {
    const normalized = normalizeImportRow(
      makeForm({
        operadora: 'vivo',
        tecnologia: '5g nr',
        status: 'EM MANUTENCAO',
        detentora: '  IHS   Towers ',
        idDetentora: ' IHS-0001 ',
        tipoEstrutura: 'rooftop',
        cep: '1310100',
        dataAtivacao: '15/03/2024',
        altura: '42 m',
        latitude: "-22° 54' 3,29\"",
        longitude: "47° 03' 37,89\" O",
        uf: 'sp',
      }),
      DEFAULT_ERB_CONFIG
    );

    expect(normalized).toMatchObject({
      operadora: 'Vivo',
      tecnologia: '5G NR',
      status: 'Em manutenção',
      detentora: 'IHS Towers',
      idDetentora: 'IHS-0001',
      tipoEstrutura: 'Rooftop',
      cep: '01310100',
      dataAtivacao: '2024-03-15',
      altura: '42',
      uf: 'SP',
    });

    const prepared = prepareImportRows([{ linha: 2, dados: normalized }], DEFAULT_ERB_CONFIG);
    expect(prepared.errors).toEqual([]);
    expect(prepared.valid[0]).toMatchObject({
      linha: 2,
      input: {
        operadora: 'Vivo',
        status: 'Em manutenção',
        detentora: 'IHS Towers',
        idDetentora: 'IHS-0001',
        cep: '01310-100',
        dataAtivacao: '2024-03-15',
        altura: 42,
        latitude: -22.900914,
        longitude: -47.060525,
      },
    });
  });

  it('separa linhas válidas das inválidas com os erros por linha', () => {
    const result = prepareImportRows(
      [
        { linha: 2, dados: makeForm({ siteId: 'SPO-1', endId: 'END-1' }) },
        {
          linha: 3,
          dados: makeForm({
            siteId: '',
            endId: '',
            operadora: 'Inexistente',
            latitude: '95',
            status: '',
          }),
        },
        { linha: 5, dados: makeForm({ siteId: 'SPO-2', endId: 'END-2', dataAtivacao: '31/02/2024' }) },
      ],
      DEFAULT_ERB_CONFIG
    );

    expect(result.valid.map((row) => row.linha)).toEqual([2]);
    expect(result.errors).toHaveLength(2);

    const [line3, line5] = result.errors;
    expect(line3.linha).toBe(3);
    expect(line3.siteId).toBe('');
    expect(line3.campos).toMatchObject({
      siteId: 'Site ID é obrigatório.',
      endId: 'End ID é obrigatório.',
      operadora: 'Selecione uma opção válida para operadora.',
      status: 'Status é obrigatório.',
      latitude: 'Informe uma latitude válida em decimal ou graus (entre -90 e 90).',
    });
    expect(describeImportError(line3)).toContain('Site ID é obrigatório.');
    expect(describeImportError(line3)).toContain('latitude válida');

    expect(line5.linha).toBe(5);
    expect(line5.siteId).toBe('SPO-2');
    expect(line5.campos?.dataAtivacao).toBe('Informe uma data de ativação válida.');
    expect(describeImportError(line5)).toBe('Informe uma data de ativação válida.');
  });

  it('descreve erros do servidor sem campos usando a mensagem original', () => {
    const serverError: ErbImportRowError = {
      linha: 7,
      siteId: 'SPO-1',
      endId: 'END-1',
      mensagem: 'Falha inesperada na linha.',
      campos: null,
    };
    expect(describeImportError(serverError)).toBe('Falha inesperada na linha.');
  });
});

describe('modelos e relatório CSV', () => {
  it('gera o modelo XLSX com as abas ERBs e Instruções e cabeçalhos corretos', async () => {
    const bytes = createTemplateXlsx();
    const workbook = XLSX.read(bytes, { type: 'array' });

    expect(workbook.SheetNames).toEqual(['ERBs', 'Instruções']);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.ERBs, {
      header: 1,
      defval: '',
      raw: true,
    });
    expect(rows).toEqual([HEADERS]);
    const instructions = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets['Instruções'], {
      header: 1,
      defval: '',
      raw: true,
    });
    expect(String(instructions[0][0])).toContain('Modelo de importação');
    expect(instructions.some((row) => row[0] === 'Site ID' && row[1] === 'Sim')).toBe(true);

    // O modelo possui apenas cabeçalho, então o upload orienta a preencher dados.
    const fileBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    await expectImportFileError(
      parseImportFile(new File([fileBuffer], 'modelo.xlsx')),
      /não contém linhas de dados/
    );
  });

  it('gera o modelo CSV com BOM, separador ponto e vírgula e cabeçalhos', () => {
    const csv = createTemplateCsv();
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.replace('\uFEFF', '').trim()).toBe(HEADERS.join(';'));
  });

  it('gera relatório de erros CSV com escaping e descrição amigável', () => {
    const errors: ErbImportRowError[] = [
      {
        linha: 3,
        siteId: 'SPO;1',
        endId: 'END-1',
        mensagem: 'Erro',
        campos: { siteId: 'Site ID é obrigatório.', endId: 'End ID é obrigatório.' },
      },
      {
        linha: 8,
        siteId: '',
        endId: '',
        mensagem: 'Falha inesperada na linha.',
        campos: null,
      },
    ];
    const csv = buildImportErrorReportCsv(errors);
    const lines = csv.replace('\uFEFF', '').trim().split('\r\n');

    expect(lines[0]).toBe('Linha;Site ID;End ID;Erro');
    expect(lines[1]).toBe('3;"SPO;1";END-1;Site ID é obrigatório. End ID é obrigatório.');
    expect(lines[2]).toBe('8;;;Falha inesperada na linha.');
  });
});
