import type { ErbFilters, ErbSortKey } from './types';

export const ERB_OPERADORAS = [
  'Vivo',
  'Claro',
  'TIM',
  'Oi',
  'Algar Telecom',
  'Outra',
] as const;

export const ERB_TECNOLOGIAS = [
  '5G NR',
  '4G LTE',
  '3G UMTS',
  '2G GSM',
  'NB-IoT',
] as const;

export const ERB_STATUS = ['Ativa', 'Em manutenção', 'Inativa', 'Planejada'] as const;

export const ERB_TIPOS_ESTRUTURA = [
  'Torre',
  'Rooftop',
  'Monopolo',
  'Poste',
  'Small Cell',
  'Outra',
] as const;

export const ERB_UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
] as const;

export const FILTRO_TODOS_STATUS = 'Todos os status';
export const FILTRO_TODAS_OPERADORAS = 'Todas operadoras';
export const FILTRO_TODAS_UFS = 'Todas UFs';

export const EMPTY_FILTERS: ErbFilters = {
  busca: '',
  status: '',
  operadora: '',
  uf: '',
};

export const DEFAULT_SORT: { key: ErbSortKey; direction: 'ASC' | 'DESC' } = {
  key: 'atualizadoEm',
  direction: 'DESC',
};

export const PAGE_SIZES = [10, 20, 50];
