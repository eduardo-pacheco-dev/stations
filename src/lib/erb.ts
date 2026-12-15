import type {
  ErbFilters,
  ErbRecord,
  ErbSortKey,
  ErbSummary,
  SortDirection,
} from '../types';
import { formatDecimalDegrees } from './coordinates';

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

const STATUS_ORDER: Record<string, number> = {
  Ativa: 0,
  'Em manutenção': 1,
  Planejada: 2,
  Inativa: 3,
};

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Remove acentos e converte para minúsculas para buscas tolerantes. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function hasActiveFilters(filters: ErbFilters): boolean {
  return (
    filters.busca.trim() !== '' ||
    filters.status !== '' ||
    filters.operadora !== '' ||
    filters.uf !== ''
  );
}

export function filterErbs(records: ErbRecord[], filters: ErbFilters): ErbRecord[] {
  const terms = normalizeText(filters.busca).split(/\s+/).filter(Boolean);

  return records.filter((record) => {
    if (filters.status && record.status !== filters.status) {
      return false;
    }
    if (filters.operadora && record.operadora !== filters.operadora) {
      return false;
    }
    if (filters.uf && record.uf !== filters.uf) {
      return false;
    }
    if (terms.length === 0) {
      return true;
    }
    const searchable = normalizeText(
      [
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
        record.tipoEstrutura,
      ].join(' ')
    );
    return terms.every((term) => searchable.includes(term));
  });
}

function compareByKey(a: ErbRecord, b: ErbRecord, key: ErbSortKey): number {
  switch (key) {
    case 'status': {
      const orderA = STATUS_ORDER[a.status];
      const orderB = STATUS_ORDER[b.status];
      if (orderA !== undefined && orderB !== undefined) {
        return orderA - orderB;
      }
      if (orderA !== undefined) {
        return -1;
      }
      if (orderB !== undefined) {
        return 1;
      }
      return collator.compare(a.status, b.status);
    }
    case 'atualizadoEm':
    case 'id':
      return collator.compare(a[key], b[key]);
    default:
      return collator.compare(a[key] ?? '', b[key] ?? '');
  }
}

export function sortErbs(
  records: ErbRecord[],
  key: ErbSortKey,
  direction: SortDirection
): ErbRecord[] {
  const factor = direction === 'ASC' ? 1 : -1;
  return [...records].sort((a, b) => {
    const primary = compareByKey(a, b, key) * factor;
    if (primary !== 0) {
      return primary;
    }
    // Desempate estável e previsível pelo código.
    return collator.compare(a.id, b.id);
  });
}

export function summarizeErbs(records: ErbRecord[]): ErbSummary {
  const total = records.length;
  let ativas = 0;
  let emManutencao = 0;
  let inativas = 0;
  let planejadas = 0;

  for (const record of records) {
    switch (record.status) {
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
    total,
    ativas,
    emManutencao,
    inativas,
    planejadas,
    percentualAtivas: total === 0 ? 0 : Math.round((ativas / total) * 100),
    percentualManutencao: total === 0 ? 0 : Math.round((emManutencao / total) * 100),
  };
}

export function formatDateTime(iso: string): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return dateTimeFormatter.format(date);
}

/** Formata data sem horário (aaaa-mm-dd) sem sofrer deslocamento de fuso. */
export function formatDateOnly(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return '—';
  }
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatCoordinate(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return '—';
  }
  return formatDecimalDegrees(value);
}

export function formatHeight(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return 'Não informada';
  }
  const formatted = Number.isInteger(value)
    ? String(value)
    : value.toFixed(1).replace('.', ',');
  return `${formatted} m`;
}

export function formatCep(value: string): string {
  if (!value) {
    return 'Não informado';
  }
  return value;
}

export function formatAddress(record: Pick<ErbRecord, 'logradouro' | 'numero' | 'cidade' | 'uf'>): string {
  const street = [record.logradouro, record.numero].filter(Boolean).join(', ');
  return `${street} — ${record.cidade}/${record.uf}`;
}

export function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural;
}
