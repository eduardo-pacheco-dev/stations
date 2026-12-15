import type { ErbConfig, ErbFilters, ErbSortKey, TipoOpcao } from './types';

/** Listas iniciais; depois da primeira execução valem as opções da aba Configuracoes. */
export const DEFAULT_ERB_CONFIG: ErbConfig = {
  operadora: ['Vivo', 'Claro', 'TIM', 'Oi', 'Algar Telecom', 'Outra'],
  tecnologia: ['5G NR', '4G LTE', '3G UMTS', '2G GSM', 'NB-IoT'],
  status: ['Ativa', 'Em manutenção', 'Inativa', 'Planejada'],
};

export const TIPOS_OPCAO: TipoOpcao[] = ['operadora', 'tecnologia', 'status'];

export const MAX_OPCAO_LENGTH = 60;

export const OPCAO_META: Record<
  TipoOpcao,
  {
    titulo: string;
    descricao: string;
    inputLabel: string;
    placeholder: string;
    addedTitle: string;
    removedTitle: string;
    emptyMessage: string;
  }
> = {
  operadora: {
    titulo: 'Operadoras',
    descricao: 'Operadoras disponíveis no cadastro, na busca e nos filtros de ERBs.',
    inputLabel: 'Nova operadora',
    placeholder: 'Ex.: Nextel',
    addedTitle: 'Operadora adicionada',
    removedTitle: 'Operadora removida',
    emptyMessage: 'Nenhuma operadora cadastrada.',
  },
  tecnologia: {
    titulo: 'Tecnologias',
    descricao: 'Tecnologias de rede disponíveis no cadastro e na busca de ERBs.',
    inputLabel: 'Nova tecnologia',
    placeholder: 'Ex.: 5G RedCap',
    addedTitle: 'Tecnologia adicionada',
    removedTitle: 'Tecnologia removida',
    emptyMessage: 'Nenhuma tecnologia cadastrada.',
  },
  status: {
    titulo: 'Status',
    descricao: 'Status operacionais disponíveis no cadastro, nos filtros e no resumo.',
    inputLabel: 'Novo status',
    placeholder: 'Ex.: Em homologação',
    addedTitle: 'Status adicionado',
    removedTitle: 'Status removido',
    emptyMessage: 'Nenhum status cadastrado.',
  },
};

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
