import { describe, expect, it } from 'vitest';
import {
  filterErbs,
  formatAddress,
  formatCoordinate,
  formatDateOnly,
  formatDateTime,
  formatHeight,
  hasActiveFilters,
  normalizeText,
  sortErbs,
  summarizeErbs,
} from './erb';
import type { ErbRecord } from '../types';

function record(
  overrides: Partial<ErbRecord> & Pick<ErbRecord, 'id' | 'siteId' | 'endId'>
): ErbRecord {
  return {
    operadora: 'Vivo',
    tecnologia: '5G NR',
    status: 'Ativa',
    detentora: 'IHS Towers',
    idDetentora: 'IHS-0001',
    logradouro: 'Avenida Paulista',
    numero: '1578',
    cidade: 'São Paulo',
    uf: 'SP',
    cep: '01310-200',
    latitude: -23.561684,
    longitude: -46.655981,
    tipoEstrutura: 'Rooftop',
    altura: 42,
    bandas: '700 MHz, 3,5 GHz',
    dataAtivacao: '2021-06-18',
    observacoes: '',
    criadoEm: '2021-06-10T12:00:00.000Z',
    atualizadoEm: '2026-12-10T12:00:00.000Z',
    ...overrides,
  };
}

const paulista = record({
  id: 'ERB-0001',
  siteId: 'SPO-0001',
  endId: 'END-0001',
  atualizadoEm: '2026-12-10T12:00:00.000Z',
});
const se = record({
  id: 'ERB-0002',
  siteId: 'SPO-0002',
  endId: 'END-0002',
  operadora: 'Claro',
  tecnologia: '4G LTE',
  status: 'Inativa',
  logradouro: 'Praça da Sé',
  numero: '120',
  cidade: 'São Paulo',
  cep: '01001-000',
  atualizadoEm: '2026-12-14T18:40:00.000Z',
});
const campinas = record({
  id: 'ERB-0003',
  siteId: 'CPS-0003',
  endId: 'END-0003',
  operadora: 'TIM',
  tecnologia: '5G NR',
  status: 'Em manutenção',
  logradouro: 'Avenida Andrade Neves',
  numero: '1500',
  cidade: 'Campinas',
  uf: 'SP',
  cep: '13013-161',
  bandas: '2,1 GHz, 3,5 GHz',
  atualizadoEm: '2026-12-15T09:05:00.000Z',
});
const curitiba = record({
  id: 'ERB-0004',
  siteId: 'CWB-0004',
  endId: 'END-0004',
  operadora: 'Vivo',
  tecnologia: '4G LTE',
  status: 'Planejada',
  logradouro: 'Avenida do Batel',
  numero: '1750',
  cidade: 'Curitiba',
  uf: 'PR',
  cep: '80420-090',
  atualizadoEm: '2026-12-01T10:00:00.000Z',
});
const salvador = record({
  id: 'ERB-0005',
  siteId: 'SSA-0005',
  endId: 'END-0005',
  operadora: 'Claro',
  tecnologia: '4G LTE',
  status: 'Ativa',
  logradouro: 'Largo do Pelourinho',
  numero: '12',
  cidade: 'Salvador',
  uf: 'BA',
  cep: '40026-280',
  atualizadoEm: '2026-11-20T09:00:00.000Z',
});

const all = [paulista, se, campinas, curitiba, salvador];

const noFilters = { busca: '', status: '', operadora: '', uf: '' };

describe('normalizeText / hasActiveFilters', () => {
  it('remove acentos e normaliza caixa', () => {
    expect(normalizeText('  São Paulo — Manutenção ')).toBe('sao paulo — manutencao');
  });

  it('detecta filtros ativos', () => {
    expect(hasActiveFilters(noFilters)).toBe(false);
    expect(hasActiveFilters({ ...noFilters, busca: '   ' })).toBe(false);
    expect(hasActiveFilters({ ...noFilters, busca: 'erb' })).toBe(true);
    expect(hasActiveFilters({ ...noFilters, status: 'Ativa' })).toBe(true);
    expect(hasActiveFilters({ ...noFilters, operadora: 'Vivo' })).toBe(true);
    expect(hasActiveFilters({ ...noFilters, uf: 'SP' })).toBe(true);
  });
});

describe('filterErbs', () => {
  it('sem filtros retorna todos os registros', () => {
    expect(filterErbs(all, noFilters)).toHaveLength(5);
  });

  it('busca sem diferenciar acentos ou caixa em vários campos', () => {
    expect(filterErbs(all, { ...noFilters, busca: 'sao paulo' }).map((r) => r.id)).toEqual([
      'ERB-0001',
      'ERB-0002',
    ]);
    expect(filterErbs(all, { ...noFilters, busca: 'PELOURINHO' }).map((r) => r.id)).toEqual([
      'ERB-0005',
    ]);
    expect(filterErbs(all, { ...noFilters, busca: '4g cl' }).map((r) => r.id)).toEqual([
      'ERB-0002',
      'ERB-0005',
    ]);
    expect(filterErbs(all, { ...noFilters, busca: 'cps-0003' }).map((r) => r.id)).toEqual([
      'ERB-0003',
    ]);
    expect(filterErbs(all, { ...noFilters, busca: 'end-0005' }).map((r) => r.id)).toEqual([
      'ERB-0005',
    ]);
    expect(filterErbs(all, { ...noFilters, busca: 'erb-0003' }).map((r) => r.id)).toEqual([
      'ERB-0003',
    ]);
    expect(filterErbs(all, { ...noFilters, busca: 'end-0003 campinas' }).map((r) => r.id)).toEqual([
      'ERB-0003',
    ]);
    expect(filterErbs(all, { ...noFilters, busca: 'nao-existe' })).toEqual([]);
  });

  it('combina busca e filtros de status, operadora e UF', () => {
    expect(filterErbs(all, { ...noFilters, status: 'Ativa' }).map((r) => r.id)).toEqual([
      'ERB-0001',
      'ERB-0005',
    ]);
    expect(
      filterErbs(all, { ...noFilters, status: 'Ativa', operadora: 'Claro' }).map((r) => r.id)
    ).toEqual(['ERB-0005']);
    expect(filterErbs(all, { ...noFilters, uf: 'SP', busca: 'campinas' }).map((r) => r.id)).toEqual([
      'ERB-0003',
    ]);
    expect(filterErbs(all, { ...noFilters, uf: 'RJ' })).toEqual([]);
  });
});

describe('sortErbs', () => {
  it('ordena por Site ID e End ID sem alterar o array original', () => {
    const original = [...all];
    expect(sortErbs(all, 'siteId', 'ASC').map((r) => r.id)).toEqual([
      'ERB-0003',
      'ERB-0004',
      'ERB-0001',
      'ERB-0002',
      'ERB-0005',
    ]);
    expect(sortErbs(all, 'siteId', 'DESC').map((r) => r.id)).toEqual([
      'ERB-0005',
      'ERB-0002',
      'ERB-0001',
      'ERB-0004',
      'ERB-0003',
    ]);
    expect(sortErbs(all, 'endId', 'ASC').map((r) => r.id)).toEqual([
      'ERB-0001',
      'ERB-0002',
      'ERB-0003',
      'ERB-0004',
      'ERB-0005',
    ]);
    expect(all).toEqual(original);
  });

  it('ordena por atualizadoEm, status e id', () => {
    expect(sortErbs(all, 'atualizadoEm', 'DESC').map((r) => r.id)).toEqual([
      'ERB-0003',
      'ERB-0002',
      'ERB-0001',
      'ERB-0004',
      'ERB-0005',
    ]);
    expect(sortErbs(all, 'status', 'ASC').map((r) => r.id)).toEqual([
      'ERB-0001',
      'ERB-0005',
      'ERB-0003',
      'ERB-0004',
      'ERB-0002',
    ]);
    expect(sortErbs(all, 'id', 'DESC').map((r) => r.id)).toEqual([
      'ERB-0005',
      'ERB-0004',
      'ERB-0003',
      'ERB-0002',
      'ERB-0001',
    ]);
  });
});

describe('summarizeErbs', () => {
  it('conta status e calcula percentuais', () => {
    const summary = summarizeErbs(all);
    expect(summary).toEqual({
      total: 5,
      ativas: 2,
      emManutencao: 1,
      inativas: 1,
      planejadas: 1,
      percentualAtivas: 40,
      percentualManutencao: 20,
    });
  });

  it('lida com base vazia sem divisão por zero', () => {
    expect(summarizeErbs([])).toEqual({
      total: 0,
      ativas: 0,
      emManutencao: 0,
      inativas: 0,
      planejadas: 0,
      percentualAtivas: 0,
      percentualManutencao: 0,
    });
  });
});

describe('formatação', () => {
  it('formata coordenadas, altura, endereço e CEP', () => {
    expect(formatCoordinate(-23.561684)).toBe('-23,561684°');
    expect(formatCoordinate(null)).toBe('—');
    expect(formatHeight(42)).toBe('42 m');
    expect(formatHeight(42.5)).toBe('42,5 m');
    expect(formatHeight(null)).toBe('Não informada');
    expect(formatAddress(paulista)).toBe('Avenida Paulista, 1578 — São Paulo/SP');
    expect(formatAddress({ ...paulista, numero: '' })).toBe('Avenida Paulista — São Paulo/SP');
    expect(formatDateOnly('2024-03-15')).toBe('15/03/2024');
    expect(formatDateOnly('')).toBe('—');
  });

  it('formata data/hora ISO e trata valores inválidos', () => {
    const formatted = formatDateTime('2026-12-15T12:00:00.000Z');
    expect(formatted).toMatch(/15\/12\/2026/);
    expect(formatDateTime('')).toBe('—');
    expect(formatDateTime('não é data')).toBe('—');
  });
});
