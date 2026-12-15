import * as XLSX from 'xlsx';
import { ERB_TIPOS_ESTRUTURA } from '../constants';
import { optionKey } from './options';
import { validateErbForm } from './validation';
import type {
  ErbConfig,
  ErbFormErrors,
  ErbFormValues,
  ErbImportRow,
  ErbImportRowError,
  ErbInput,
} from '../types';

export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_FILE_SIZE = 5 * 1024 * 1024;
export const IMPORT_BATCH_SIZE = 25;
export const ACCEPTED_IMPORT_EXTENSIONS = ['.xlsx', '.xls', '.csv'] as const;

export interface ImportColumn {
  field: keyof ErbFormValues;
  label: string;
  required: boolean;
  aliases: string[];
  width: number;
  description: string;
  example: string;
}

export const IMPORT_COLUMNS: ImportColumn[] = [
  {
    field: 'siteId',
    label: 'Site ID',
    required: true,
    aliases: ['siteid', 'site', 'codigosite', 'sitecode'],
    width: 18,
    description: 'Código de identificação da estação (Site ID).',
    example: 'SPO-0135',
  },
  {
    field: 'endId',
    label: 'End ID',
    required: true,
    aliases: ['endid', 'end', 'codigoend', 'endcode'],
    width: 18,
    description: 'Código alternativo de identificação da estação.',
    example: 'END-0135',
  },
  {
    field: 'operadora',
    label: 'Operadora',
    required: true,
    aliases: ['operadora', 'carrier'],
    width: 18,
    description: 'Operadora cadastrada na página Configurações.',
    example: 'Vivo',
  },
  {
    field: 'tecnologia',
    label: 'Tecnologia',
    required: true,
    aliases: ['tecnologia', 'technology', 'tech'],
    width: 14,
    description: 'Tecnologia cadastrada na página Configurações.',
    example: '5G NR',
  },
  {
    field: 'status',
    label: 'Status',
    required: true,
    aliases: ['status'],
    width: 18,
    description: 'Status cadastrado na página Configurações.',
    example: 'Ativa',
  },
  {
    field: 'detentora',
    label: 'Detentora',
    required: false,
    aliases: ['detentora', 'detentor', 'proprietaria', 'owner'],
    width: 22,
    description: 'Empresa detentora da estação; opcional.',
    example: 'IHS Towers',
  },
  {
    field: 'idDetentora',
    label: 'ID Detentora',
    required: false,
    aliases: ['iddetentora', 'codigodetentora', 'detentoraid', 'ownerid'],
    width: 16,
    description: 'Código de identificação da detentora; opcional.',
    example: 'IHS-0001',
  },
  {
    field: 'logradouro',
    label: 'Logradouro',
    required: true,
    aliases: ['logradouro', 'endereco', 'rua', 'street'],
    width: 32,
    description: 'Rua, avenida, praça, rodovia etc.',
    example: 'Avenida Paulista',
  },
  {
    field: 'numero',
    label: 'Número',
    required: false,
    aliases: ['numero', 'num', 'nro', 'numeracao'],
    width: 10,
    description: 'Número do imóvel; opcional (aceita s/n).',
    example: '1578',
  },
  {
    field: 'cidade',
    label: 'Cidade',
    required: true,
    aliases: ['cidade', 'municipio', 'city'],
    width: 20,
    description: 'Nome da cidade.',
    example: 'São Paulo',
  },
  {
    field: 'uf',
    label: 'UF',
    required: true,
    aliases: ['uf', 'estado', 'state'],
    width: 8,
    description: 'Sigla do estado com 2 letras.',
    example: 'SP',
  },
  {
    field: 'cep',
    label: 'CEP',
    required: false,
    aliases: ['cep', 'codigopostal', 'postalcode', 'zip'],
    width: 12,
    description: 'CEP com 8 dígitos; opcional.',
    example: '01310-100',
  },
  {
    field: 'latitude',
    label: 'Latitude',
    required: true,
    aliases: ['latitude', 'lat'],
    width: 22,
    description: 'Graus decimais ou graus/minutos/segundos. Entre -90 e 90.',
    example: '-23,5505 ou 23°33\'1,8"S',
  },
  {
    field: 'longitude',
    label: 'Longitude',
    required: true,
    aliases: ['longitude', 'long', 'lng', 'lon'],
    width: 22,
    description: 'Graus decimais ou graus/minutos/segundos. Entre -180 e 180.',
    example: '-46,6333 ou 46°37\'59,9"W',
  },
  {
    field: 'tipoEstrutura',
    label: 'Tipo de estrutura',
    required: true,
    aliases: ['tipodeestrutura', 'tipoestrutura', 'estrutura'],
    width: 18,
    description: 'Torre, Rooftop, Monopolo, Poste, Small Cell ou Outra.',
    example: 'Rooftop',
  },
  {
    field: 'altura',
    label: 'Altura (m)',
    required: false,
    aliases: ['alturam', 'alturaemmetros', 'alturaestrutura'],
    width: 12,
    description: 'Altura da estrutura em metros; opcional (até 300).',
    example: '42',
  },
  {
    field: 'bandas',
    label: 'Bandas',
    required: false,
    aliases: ['bandas', 'bandasdefrequencia', 'frequencias', 'frequencia'],
    width: 26,
    description: 'Bandas de frequência; opcional.',
    example: '700 MHz, 2,1 GHz, 3,5 GHz',
  },
  {
    field: 'dataAtivacao',
    label: 'Data de ativação',
    required: false,
    aliases: ['datadeativacao', 'dataativacao', 'data'],
    width: 18,
    description: 'Data no formato aaaa-mm-dd ou dd/mm/aaaa; opcional.',
    example: '2024-03-15',
  },
  {
    field: 'observacoes',
    label: 'Observações',
    required: false,
    aliases: ['observacoes', 'observacao', 'obs', 'notas', 'comentarios'],
    width: 40,
    description: 'Informações adicionais; opcional (até 1000 caracteres).',
    example: 'Cobertura prioritária da Avenida Paulista.',
  },
];

export class ImportFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportFileError';
  }
}

export interface ParsedImportFile {
  fileName: string;
  totalRows: number;
  rows: ErbImportRow[];
  columnsFound: Array<{ field: keyof ErbFormValues; header: string }>;
  ignoredHeaders: string[];
  headerRowNumber: number;
}

type FieldColumnMap = Map<keyof ErbFormValues, { index: number; header: string }>;

function headerKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const HEADER_LOOKUP: Record<string, keyof ErbFormValues> = (() => {
  const lookup: Record<string, keyof ErbFormValues> = {};
  for (const column of IMPORT_COLUMNS) {
    for (const alias of [column.label, ...column.aliases]) {
      lookup[headerKey(alias)] = column.field;
    }
  }
  return lookup;
})();

const COLUMN_BY_FIELD = new Map<keyof ErbFormValues, ImportColumn>(
  IMPORT_COLUMNS.map((column) => [column.field, column])
);

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

function decodeCsvBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    // Arquivos CSV gerados pelo Excel pt-BR costumam usar Windows-1252.
    return new TextDecoder('windows-1252').decode(bytes).replace(/^\uFEFF/, '');
  }
}

function detectCsvDelimiter(text: string): string {
  const candidates = [';', ',', '\t'];
  const lines = text
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .slice(0, 10);
  let best = ',';
  let bestCount = 0;

  // Analisa as primeiras linhas não vazias: um título sem separadores não pode
  // esconder o delimitador real usado na linha de cabeçalho.
  for (const line of lines) {
    for (const candidate of candidates) {
      let count = 0;
      let inQuotes = false;
      for (let index = 0; index < line.length; index += 1) {
        const char = line[index];
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (!inQuotes && char === candidate) {
          count += 1;
        }
      }
      if (count > bestCount) {
        bestCount = count;
        best = candidate;
      }
    }
  }
  return best;
}

function cellToText(value: unknown, column: ImportColumn): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (value instanceof Date) {
    return formatDateParts(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }
  if (typeof value === 'number') {
    if (column.field === 'dataAtivacao' && Number.isFinite(value)) {
      // Células de data do Excel chegam como número de série (ex.: 45366).
      const parseDateCode = (
        XLSX.SSF as unknown as {
          parse_date_code?: (serial: number) => { y: number; m: number; d: number } | null;
        }
      ).parse_date_code;
      const parsed = parseDateCode ? parseDateCode(value) : null;
      if (parsed && parsed.y && parsed.m && parsed.d) {
        return formatDateParts(parsed.y, parsed.m, parsed.d);
      }
    }
    return String(value);
  }
  if (typeof value === 'boolean') {
    return value ? 'Sim' : 'Não';
  }
  return String(value).replace(/\u00a0/g, ' ').trim();
}

function analyzeHeaderRow(row: unknown[]): {
  columns: FieldColumnMap;
  ignored: string[];
  duplicates: Array<{ field: keyof ErbFormValues; first: string; second: string }>;
} {
  const columns: FieldColumnMap = new Map();
  const ignored: string[] = [];
  const duplicates: Array<{ field: keyof ErbFormValues; first: string; second: string }> = [];

  for (let index = 0; index < row.length; index += 1) {
    const raw = cellToText(row[index], IMPORT_COLUMNS[0]);
    if (raw === '') {
      continue;
    }
    const field = HEADER_LOOKUP[headerKey(raw)];
    if (!field) {
      ignored.push(raw);
      continue;
    }
    const existing = columns.get(field);
    if (existing) {
      duplicates.push({ field, first: existing.header, second: raw });
      continue;
    }
    columns.set(field, { index, header: raw });
  }

  return { columns, ignored, duplicates };
}

function isSupportedExtension(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return ACCEPTED_IMPORT_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

/**
 * Lê um arquivo .xlsx, .xls ou .csv, localiza o cabeçalho, mapeia as colunas e
 * devolve as linhas de dados com os valores como texto. Não valida o conteúdo
 * das ERBs (isso é feito por prepareImportRows).
 */
export async function parseImportFile(file: File): Promise<ParsedImportFile> {
  if (!isSupportedExtension(file.name)) {
    throw new ImportFileError(
      'Formato de arquivo não suportado. Envie um arquivo .xlsx, .xls ou .csv.'
    );
  }
  if (file.size === 0) {
    throw new ImportFileError('O arquivo está vazio.');
  }
  if (file.size > MAX_IMPORT_FILE_SIZE) {
    throw new ImportFileError(
      'O arquivo excede o limite de 5 MB. Divida os dados em arquivos menores.'
    );
  }

  const buffer = await file.arrayBuffer();
  const lowerName = file.name.toLowerCase();
  let workbook: XLSX.WorkBook;
  try {
    if (lowerName.endsWith('.csv')) {
      const text = decodeCsvBuffer(buffer);
      if (text.trim() === '') {
        throw new ImportFileError('O arquivo está vazio.');
      }
      workbook = XLSX.read(text, {
        type: 'string',
        FS: detectCsvDelimiter(text),
        raw: true,
      } as XLSX.ParsingOptions);
    } else {
      workbook = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: false });
    }
  } catch (error) {
    if (error instanceof ImportFileError) {
      throw error;
    }
    throw new ImportFileError(
      'Não foi possível ler o arquivo. Verifique se ele é um CSV ou Excel válido e não está protegido por senha.'
    );
  }

  if (workbook.SheetNames.length === 0) {
    throw new ImportFileError('O arquivo não contém planilhas.');
  }
  const preferredSheet = workbook.SheetNames.find(
    (name) => headerKey(name) === 'erbs'
  );
  const worksheet = workbook.Sheets[preferredSheet ?? workbook.SheetNames[0]];
  if (!worksheet || !worksheet['!ref']) {
    throw new ImportFileError('A planilha está vazia.');
  }

  const range = XLSX.utils.decode_range(worksheet['!ref']);
  const originRow = range.s.r + 1; // linha real (1-based) da primeira linha lida

  // raw: true mantém os valores originais: números e datas do Excel são
  // convertidos por cellToText; CSV permanece como texto.
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    raw: true,
    blankrows: true,
  }) as unknown[][];

  if (matrix.length === 0) {
    throw new ImportFileError('A planilha está vazia.');
  }

  // O cabeçalho pode estar na primeira linha ou logo abaixo de um título.
  let best: {
    index: number;
    columns: FieldColumnMap;
    ignored: string[];
    duplicates: Array<{ field: keyof ErbFormValues; first: string; second: string }>;
  } | null = null;
  const scanLimit = Math.min(matrix.length, 15);
  for (let index = 0; index < scanLimit; index += 1) {
    const analyzed = analyzeHeaderRow(matrix[index] ?? []);
    if (!best || analyzed.columns.size > best.columns.size) {
      best = { index, ...analyzed };
    }
  }

  if (!best || best.columns.size === 0) {
    throw new ImportFileError(
      'Não foi possível identificar o cabeçalho. Use o modelo de importação e mantenha a primeira linha com os nomes das colunas.'
    );
  }

  if (best.duplicates.length > 0) {
    const duplicate = best.duplicates[0];
    const label = COLUMN_BY_FIELD.get(duplicate.field)?.label ?? duplicate.field;
    throw new ImportFileError(
      `A coluna "${label}" aparece mais de uma vez no cabeçalho ("${duplicate.first}" e "${duplicate.second}"). Mantenha apenas uma.`
    );
  }

  const missing = IMPORT_COLUMNS.filter(
    (column) => column.required && !best?.columns.has(column.field)
  );
  if (missing.length > 0) {
    throw new ImportFileError(
      `Colunas obrigatórias ausentes: ${missing.map((column) => column.label).join(', ')}. Use o modelo para conferir os nomes das colunas.`
    );
  }

  const rows: ErbImportRow[] = [];
  for (let index = best.index + 1; index < matrix.length; index += 1) {
    const rawRow = matrix[index] ?? [];
    const values = {} as ErbFormValues;
    let hasValue = false;

    for (const column of IMPORT_COLUMNS) {
      const position = best.columns.get(column.field)?.index;
      const rawValue =
        position !== undefined && position < rawRow.length
          ? cellToText(rawRow[position], column)
          : '';
      values[column.field] = rawValue;
      if (rawValue !== '') {
        hasValue = true;
      }
    }

    if (hasValue) {
      rows.push({ linha: originRow + index, dados: values });
    }
  }

  if (rows.length === 0) {
    throw new ImportFileError(
      'A planilha não contém linhas de dados para importar. Preencha a aba "ERBs" a partir da linha 2.'
    );
  }

  if (rows.length > MAX_IMPORT_ROWS) {
    throw new ImportFileError(
      `O arquivo possui ${rows.length} linhas de dados; o limite por importação é de ${MAX_IMPORT_ROWS} linhas. Divida o arquivo em partes.`
    );
  }

  const columnsFound = IMPORT_COLUMNS.filter((column) => best?.columns.has(column.field)).map(
    (column) => ({ field: column.field, header: best?.columns.get(column.field)?.header ?? column.label })
  );

  return {
    fileName: file.name,
    totalRows: rows.length,
    rows,
    columnsFound,
    ignoredHeaders: best.ignored,
    headerRowNumber: originRow + best.index,
  };
}

function canonicalOption(value: string, options: readonly string[]): string {
  const trimmed = value.trim();
  if (trimmed === '') {
    return '';
  }
  const key = optionKey(trimmed);
  return options.find((option) => optionKey(option) === key) ?? trimmed;
}

function normalizeCepForImport(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits === '') {
    return '';
  }
  // CEPs numéricos no Excel perdem o zero à esquerda (ex.: 1310100 → 01310100).
  return digits.length === 7 ? digits.padStart(8, '0') : digits;
}

function normalizeDateForImport(value: string): string {
  const text = value.trim();
  if (text === '') {
    return '';
  }
  const brazilian = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (brazilian) {
    return formatDateParts(Number(brazilian[3]), Number(brazilian[2]), Number(brazilian[1]));
  }
  const isoWithTime = /^(\d{4}-\d{2}-\d{2})(?:[T\s].*)?$/.exec(text);
  if (isoWithTime) {
    return isoWithTime[1];
  }
  return text;
}

/**
 * Aplica normalizações específicas de importação antes da validação:
 * opções equivalentes (sem caixa/acentos) viram o valor canônico da lista,
 * CEP ganha zero à esquerda, datas dd/mm/aaaa viram aaaa-mm-dd e "42 m" vira "42".
 */
export function normalizeImportRow(raw: ErbFormValues, config: ErbConfig): ErbFormValues {
  const pick = (field: keyof ErbFormValues) => (raw[field] ?? '').trim();
  return {
    siteId: pick('siteId'),
    endId: pick('endId'),
    operadora: canonicalOption(pick('operadora'), config.operadora),
    tecnologia: canonicalOption(pick('tecnologia'), config.tecnologia),
    status: canonicalOption(pick('status'), config.status),
    detentora: pick('detentora').replace(/\s+/g, ' '),
    idDetentora: pick('idDetentora').replace(/\s+/g, ' '),
    logradouro: pick('logradouro'),
    numero: pick('numero'),
    cidade: pick('cidade'),
    uf: pick('uf').toUpperCase(),
    cep: normalizeCepForImport(pick('cep')),
    latitude: pick('latitude'),
    longitude: pick('longitude'),
    tipoEstrutura: canonicalOption(pick('tipoEstrutura'), ERB_TIPOS_ESTRUTURA),
    altura: pick('altura').replace(/\s*m$/i, '').trim(),
    bandas: pick('bandas'),
    dataAtivacao: normalizeDateForImport(pick('dataAtivacao')),
    observacoes: (raw.observacoes ?? '').replace(/\r\n?/g, '\n').trim(),
  };
}

function compactErrors(errors: ErbFormErrors): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [field, message] of Object.entries(errors)) {
    if (typeof message === 'string' && message.trim() !== '') {
      result[field] = message;
    }
  }
  return result;
}

export interface PreparedImportRows {
  valid: Array<{ linha: number; input: ErbInput }>;
  errors: ErbImportRowError[];
}

/**
 * Normaliza e valida todas as linhas no cliente. As válidas seguem para o
 * servidor em lotes; as inválidas já entram no relatório de erros.
 */
export function prepareImportRows(
  rows: ErbImportRow[],
  config: ErbConfig
): PreparedImportRows {
  const valid: Array<{ linha: number; input: ErbInput }> = [];
  const errors: ErbImportRowError[] = [];

  for (const row of rows) {
    const normalized = normalizeImportRow(row.dados, config);
    const { errors: validationErrors, data } = validateErbForm(normalized, config);
    if (data) {
      valid.push({ linha: row.linha, input: data });
    } else {
      errors.push({
        linha: row.linha,
        siteId: normalized.siteId,
        endId: normalized.endId,
        mensagem: 'Verifique os campos destacados e tente novamente.',
        campos: compactErrors(validationErrors),
      });
    }
  }

  return { valid, errors };
}

/** Texto amigável com todos os motivos de erro de uma linha. */
export function describeImportError(error: ErbImportRowError): string {
  const details = error.campos
    ? Array.from(
        new Set(
          Object.values(error.campos).filter(
            (message): message is string =>
              typeof message === 'string' && message.trim() !== ''
          )
        )
      )
    : [];
  return details.length > 0 ? details.join(' ') : error.mensagem || 'Não foi possível importar a linha.';
}

/** Gera o modelo .xlsx com a aba "ERBs" (somente cabeçalho) e "Instruções". */
export function createTemplateXlsx(): Uint8Array {
  const workbook = XLSX.utils.book_new();

  const dataSheet = XLSX.utils.aoa_to_sheet([IMPORT_COLUMNS.map((column) => column.label)]);
  dataSheet['!cols'] = IMPORT_COLUMNS.map((column) => ({ wch: column.width }));
  XLSX.utils.book_append_sheet(workbook, dataSheet, 'ERBs');

  const instructions: Array<Array<string>> = [
    ['Modelo de importação em massa de ERBs'],
    [],
    ['1. Preencha a aba "ERBs", mantendo a primeira linha (cabeçalhos) e uma ERB por linha.'],
    ['2. Não altere os nomes das colunas. Colunas opcionais podem ficar vazias.'],
    ['3. Operadora, Tecnologia, Status e Tipo de estrutura devem usar valores existentes nas listas do sistema (não diferencia maiúsculas/minúsculas nem acentos).'],
    ['4. Latitude e longitude aceitam graus decimais (ex.: -23,5505) ou graus/minutos/segundos (ex.: -23°33\'1,8"S).'],
    ['5. Data de ativação: use aaaa-mm-dd (ex.: 2024-03-15) ou dd/mm/aaaa (ex.: 15/03/2024). Opcional.'],
    ['6. CEP: opcional, com 8 dígitos. Se o Excel remover o zero à esquerda, o sistema completa.'],
    ['7. Linhas vazias são ignoradas. Limite: 1.000 linhas por arquivo; formatos aceitos: .xlsx, .xls e .csv.'],
    ['8. Linhas válidas são cadastradas; linhas com erro não são importadas e aparecem no relatório de erros.'],
    [],
    ['Coluna', 'Obrigatória', 'Descrição', 'Exemplo'],
    ...IMPORT_COLUMNS.map((column) => [
      column.label,
      column.required ? 'Sim' : 'Não',
      column.description,
      column.example,
    ]),
  ];
  const instructionsSheet = XLSX.utils.aoa_to_sheet(instructions);
  instructionsSheet['!cols'] = [{ wch: 22 }, { wch: 12 }, { wch: 80 }, { wch: 34 }];
  XLSX.utils.book_append_sheet(workbook, instructionsSheet, 'Instruções');

  const output = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return output instanceof Uint8Array ? output : new Uint8Array(output);
}

function csvEscape(value: string | number): string {
  const text = String(value ?? '');
  if (/[;"\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Gera o modelo .csv (cabeçalho apenas, separado por ponto e vírgula). */
export function createTemplateCsv(): string {
  return `\uFEFF${IMPORT_COLUMNS.map((column) => csvEscape(column.label)).join(';')}\r\n`;
}

/** Gera o relatório de erros em CSV compatível com o Excel pt-BR. */
export function buildImportErrorReportCsv(errors: ErbImportRowError[]): string {
  const lines = ['Linha;Site ID;End ID;Erro'];
  for (const error of errors) {
    lines.push(
      [
        error.linha,
        csvEscape(error.siteId),
        csvEscape(error.endId),
        csvEscape(describeImportError(error)),
      ].join(';')
    );
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
