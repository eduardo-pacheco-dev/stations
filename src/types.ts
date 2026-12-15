export interface ErbInput {
  nome: string;
  operadora: string;
  tecnologia: string;
  status: string;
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
  | 'nome'
  | 'operadora'
  | 'tecnologia'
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
