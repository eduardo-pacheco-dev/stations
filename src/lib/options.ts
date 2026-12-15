import { MAX_OPCAO_LENGTH } from '../constants';

/** Remove espaços extras nas pontas e entre palavras. */
export function normalizeOptionValue(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Chave de comparação: sem acentos, sem caixa e com espaços normalizados. */
export function optionKey(value: string): string {
  return normalizeOptionValue(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Valida uma nova opção antes de enviar ao servidor.
 * Retorna a mensagem de erro ou null quando o valor é válido.
 */
export function validateNewOption(value: string, existing: string[]): string | null {
  const normalized = normalizeOptionValue(value);
  if (normalized === '') {
    return 'Informe um nome para a opção.';
  }
  if (normalized.length > MAX_OPCAO_LENGTH) {
    return `Use no máximo ${MAX_OPCAO_LENGTH} caracteres.`;
  }
  if (normalized.includes(',')) {
    return 'Não utilize vírgulas.';
  }
  const key = optionKey(normalized);
  if (existing.some((option) => optionKey(option) === key)) {
    return 'Já existe uma opção com esse nome.';
  }
  return null;
}

export function sanitizeFiltersWithConfig<T extends { status: string; operadora: string }>(
  filters: T,
  config: { status: string[]; operadora: string[] }
): T {
  return {
    ...filters,
    status: filters.status && config.status.includes(filters.status) ? filters.status : '',
    operadora:
      filters.operadora && config.operadora.includes(filters.operadora) ? filters.operadora : '',
  };
}
