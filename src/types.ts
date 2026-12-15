export type TipoOpcao = 'operadora' | 'tecnologia' | 'status';

export interface ErbConfig {
  operadora: string[];
  tecnologia: string[];
  status: string[];
}

export interface ErbConfigUsage {
  operadora: Record<string, number>;
  tecnologia: Record<string, number>;
  status: Record<string, number>;
}

export interface ErbConfigWithUsage extends ErbConfig {
  uso: ErbConfigUsage;
}

export interface ErbInput {
  siteId: string;
  endId: string;
  operadora: string;
  tecnologia: string;
  status: string;
  detentora: string;
  idDetentora: string;
  logradouro: string;
  numero: string;
  cidade: string;
  uf: string;
  cep: string;
  latitude: number;
  longitude: number;
  tipoEstrutura: string;
  altura: number | null;
  bandas: string;
  dataAtivacao: string;
  observacoes: string;
}

export interface ErbRecord extends ErbInput {
  id: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface ErbComment {
  id: string;
  erbId: string;
  autor: string;
  texto: string;
  criadoEm: string;
}

export interface ErbImportBatchItem {
  linha: number;
  dados: ErbInput;
}

export interface ErbImportRowError {
  linha: number;
  siteId: string;
  endId: string;
  mensagem: string;
  campos?: Record<string, string> | null;
}

export interface ErbImportResult {
  registros: ErbRecord[];
  erros: ErbImportRowError[];
}

export interface ErbImportRow {
  /** Número da linha no arquivo (o cabeçalho é a linha 1). */
  linha: number;
  dados: ErbFormValues;
}

/** Todos os campos do formulário são mantidos como texto durante a edição. */
export type ErbFormValues = Record<keyof ErbInput, string>;

export type ErbField = keyof ErbInput;

export type ErbFormErrors = Partial<Record<ErbField | '_form', string>>;

export interface ErbFilters {
  busca: string;
  status: string;
  operadora: string;
  uf: string;
}

export type ErbSortKey =
  | 'id'
  | 'siteId'
  | 'endId'
  | 'operadora'
  | 'tecnologia'
  | 'detentora'
  | 'idDetentora'
  | 'cidade'
  | 'uf'
  | 'status'
  | 'atualizadoEm';

export type SortDirection = 'ASC' | 'DESC';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';

export interface ToastMessage {
  id: number;
  kind: ToastKind;
  title: string;
  subtitle?: string;
}

export interface ErbSummary {
  total: number;
  ativas: number;
  emManutencao: number;
  inativas: number;
  planejadas: number;
  percentualAtivas: number;
  percentualManutencao: number;
}

export interface ErbQuery {
  busca: string;
  status: string;
  operadora: string;
  uf: string;
  ordenarPor: ErbSortKey;
  direcao: SortDirection;
  pagina: number;
  tamanhoPagina: number;
}

export interface ErbPagination {
  pagina: number;
  tamanhoPagina: number;
  totalItens: number;
  totalPaginas: number;
}

export interface ErbQueryResult {
  registros: ErbRecord[];
  paginacao: ErbPagination;
  resumo: ErbSummary;
}
