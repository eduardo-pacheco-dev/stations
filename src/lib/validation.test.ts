import { describe, expect, it } from 'vitest';
import {
  createEmptyFormValues,
  formatCepInput,
  isValidDateOnly,
  parseDecimalInput,
  recordToFormValues,
  validateErbForm,
} from './validation';
import { DEFAULT_ERB_CONFIG } from '../constants';
import type { ErbConfig, ErbFormValues, ErbRecord } from '../types';

const validate = (values: ErbFormValues, config: ErbConfig = DEFAULT_ERB_CONFIG) =>
  validateErbForm(values, config);

function validForm(overrides: Partial<ErbFormValues> = {}): ErbFormValues {
  return {
    ...createEmptyFormValues(),
    siteId: 'SPO-0135',
    endId: 'END-0135',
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
    bandas: '700 MHz, 2,1 GHz',
    dataAtivacao: '2024-03-15',
    observacoes: 'Linha 1\nLinha 2',
    ...overrides,
  };
}

describe('parseDecimalInput', () => {
  it('aceita vírgula e ponto como separador decimal', () => {
    expect(parseDecimalInput('-23,5614')).toBe(-23.5614);
    expect(parseDecimalInput('-23.5614')).toBe(-23.5614);
    expect(parseDecimalInput(' 42 ')).toBe(42);
    expect(parseDecimalInput('+8.5')).toBe(8.5);
  });

  it('rejeita vazio, texto, separadores misturados e notação não decimal', () => {
    expect(parseDecimalInput('')).toBeNull();
    expect(parseDecimalInput('abc')).toBeNull();
    expect(parseDecimalInput('1.234,56')).toBeNull();
    expect(parseDecimalInput('1e3')).toBeNull();
    expect(parseDecimalInput('--1')).toBeNull();
  });
});

describe('formatCepInput / isValidDateOnly', () => {
  it('mascara o CEP progressivamente e limita a 8 dígitos', () => {
    expect(formatCepInput('01310')).toBe('01310');
    expect(formatCepInput('01310100')).toBe('01310-100');
    expect(formatCepInput('01310-100123')).toBe('01310-100');
    expect(formatCepInput('abc01310xyz100')).toBe('01310-100');
  });

  it('valida datas reais incluindo anos bissextos', () => {
    expect(isValidDateOnly('2024-02-29')).toBe(true);
    expect(isValidDateOnly('2023-02-29')).toBe(false);
    expect(isValidDateOnly('2026-13-01')).toBe(false);
    expect(isValidDateOnly('15/03/2024')).toBe(false);
    expect(isValidDateOnly('1899-12-31')).toBe(false);
  });
});

describe('validateErbForm', () => {
  it('normaliza um formulário válido', () => {
    const result = validate(
      validForm({
        uf: 'sp',
        siteId: '  SPO-0135  ',
        endId: '  END   0135 ',
        detentora: '  IHS   Towers ',
        idDetentora: '  IHS-0135  ',
        numero: '  s/n  ',
      })
    );
    expect(result.errors).toEqual({});
    expect(result.data).toEqual({
      siteId: 'SPO-0135',
      endId: 'END 0135',
      operadora: 'Vivo',
      tecnologia: '5G NR',
      status: 'Ativa',
      detentora: 'IHS Towers',
      idDetentora: 'IHS-0135',
      logradouro: 'Avenida Paulista',
      numero: 's/n',
      cidade: 'São Paulo',
      uf: 'SP',
      cep: '01310-100',
      latitude: -23.5614,
      longitude: -46.6559,
      tipoEstrutura: 'Rooftop',
      altura: 42.5,
      bandas: '700 MHz, 2,1 GHz',
      dataAtivacao: '2024-03-15',
      observacoes: 'Linha 1\nLinha 2',
    });
  });

  it('exige todos os campos obrigatórios', () => {
    const result = validate(createEmptyFormValues());
    expect(result.data).toBeNull();
    for (const field of [
      'siteId',
      'endId',
      'operadora',
      'tecnologia',
      'status',
      'logradouro',
      'cidade',
      'uf',
      'latitude',
      'longitude',
      'tipoEstrutura',
    ]) {
      expect(result.errors[field as keyof typeof result.errors]).toBeTruthy();
    }
    expect(result.errors.numero).toBeUndefined();
    expect(result.errors.cep).toBeUndefined();
    expect(result.errors.altura).toBeUndefined();
    expect(result.errors.bandas).toBeUndefined();
    expect(result.errors.dataAtivacao).toBeUndefined();
    expect(result.errors.observacoes).toBeUndefined();
  });

  it('valida limites, opções e formatos', () => {
    const result = validate(
      validForm({
        siteId: 'x'.repeat(101),
        endId: 'y'.repeat(101),
        operadora: 'Nextel',
        tecnologia: '6G',
        status: 'Desligada',
        logradouro: '',
        numero: 'x'.repeat(21),
        cidade: '',
        uf: 'XX',
        cep: '1234',
        latitude: '91',
        longitude: '-181',
        tipoEstrutura: 'Balão',
        altura: '301',
        bandas: 'x'.repeat(121),
        dataAtivacao: '2026-02-30',
        observacoes: 'x'.repeat(1001),
      })
    );

    expect(result.data).toBeNull();
    for (const field of [
      'siteId',
      'endId',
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
      'bandas',
      'dataAtivacao',
      'observacoes',
    ]) {
      expect(result.errors[field as keyof typeof result.errors]).toBeTruthy();
    }
  });

  it('aceita limites exatos e campos opcionais vazios', () => {
    const result = validate(
      validForm({
        cep: '',
        numero: '',
        altura: '',
        bandas: '',
        dataAtivacao: '',
        observacoes: '',
        latitude: '-90',
        longitude: '180',
        siteId: 'S'.repeat(100),
        endId: 'E'.repeat(100),
      })
    );
    expect(result.errors).toEqual({});
    expect(result.data?.siteId).toBe('S'.repeat(100));
    expect(result.data?.endId).toBe('E'.repeat(100));
    expect(result.data?.latitude).toBe(-90);
    expect(result.data?.longitude).toBe(180);
    expect(result.data?.altura).toBeNull();
    expect(result.data?.cep).toBe('');
  });

  it('valida Detentora e ID Detentora como campos opcionais com limites de tamanho', () => {
    const empty = validate(validForm({ detentora: '   ', idDetentora: '' }));
    expect(empty.errors).toEqual({});
    expect(empty.data?.detentora).toBe('');
    expect(empty.data?.idDetentora).toBe('');

    const tooLong = validate(
      validForm({ detentora: 'D'.repeat(101), idDetentora: 'I'.repeat(61) })
    );
    expect(tooLong.data).toBeNull();
    expect(tooLong.errors.detentora).toBe('Detentora deve ter no máximo 100 caracteres.');
    expect(tooLong.errors.idDetentora).toBe('ID Detentora deve ter no máximo 60 caracteres.');

    const exact = validate(validForm({ detentora: 'D'.repeat(100), idDetentora: 'I'.repeat(60) }));
    expect(exact.errors).toEqual({});
    expect(exact.data?.detentora).toHaveLength(100);
    expect(exact.data?.idDetentora).toHaveLength(60);
  });

  it('rejeita altura zero/negativa e decimais ambíguos', () => {
    expect(validate(validForm({ altura: '0' })).errors.altura).toBeTruthy();
    expect(validate(validForm({ altura: '-2' })).errors.altura).toBeTruthy();
    expect(validate(validForm({ latitude: '-23.5,4' })).errors.latitude).toBeTruthy();
    expect(validate(validForm({ longitude: 'abc' })).errors.longitude).toBeTruthy();
  });

  it('aceita latitude e longitude em graus (DMS) e converte para decimal', () => {
    const result = validate(
      validForm({
        latitude: "-22° 54' 3,29\"",
        longitude: "47° 03' 37,89\" O",
      })
    );
    expect(result.errors).toEqual({});
    expect(result.data?.latitude).toBe(-22.900914);
    expect(result.data?.longitude).toBe(-47.060525);

    // Graus com hemisfério N/S/E/W e formato sem símbolos também são aceitos.
    const hemisphere = validate(
      validForm({ latitude: "23 33 1.8 S", longitude: "46 37 59.88 E" })
    );
    expect(hemisphere.errors).toEqual({});
    expect(hemisphere.data?.latitude).toBeCloseTo(-23.5505, 6);
    expect(hemisphere.data?.longitude).toBeCloseTo(46.6333, 6);

    expect(validate(validForm({ latitude: '23° 60\' 00"' })).errors.latitude).toBeTruthy();
    expect(validate(validForm({ latitude: '95° 00\' 00" N' })).errors.latitude).toBeTruthy();
    expect(validate(validForm({ longitude: '46° 00\' 00" N' })).errors.longitude).toBeTruthy();
  });

  it('faz round-trip de um registro persistido', () => {
    const record: ErbRecord = {
      id: 'ERB-0001',
      siteId: 'SPO-0135',
      endId: 'END-0135',
      operadora: 'Vivo',
      detentora: 'IHS Towers',
      idDetentora: 'IHS-0135',
      tecnologia: '5G NR',
      status: 'Ativa',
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
      observacoes: 'Observação',
      criadoEm: '2021-06-10T12:00:00.000Z',
      atualizadoEm: '2026-12-10T12:00:00.000Z',
    };

    const form = recordToFormValues(record);
    expect(form.altura).toBe('42');
    expect(form.latitude).toBe('-23.561684');

    const { data, errors } = validate(form);
    expect(errors).toEqual({});
    expect(data).toEqual({
      siteId: record.siteId,
      endId: record.endId,
      operadora: record.operadora,
      tecnologia: record.tecnologia,
      status: record.status,
      detentora: record.detentora,
      idDetentora: record.idDetentora,
      logradouro: record.logradouro,
      numero: record.numero,
      cidade: record.cidade,
      uf: record.uf,
      cep: record.cep,
      latitude: record.latitude,
      longitude: record.longitude,
      tipoEstrutura: record.tipoEstrutura,
      altura: record.altura,
      bandas: record.bandas,
      dataAtivacao: record.dataAtivacao,
      observacoes: record.observacoes,
    });
  });

  it('converte altura nula em campo vazio', () => {
    const form = recordToFormValues({
      ...(validate(validForm()).data as NonNullable<ReturnType<typeof validateErbForm>['data']>),
      id: 'ERB-0009',
      criadoEm: '2026-01-01T00:00:00.000Z',
      atualizadoEm: '2026-01-01T00:00:00.000Z',
      altura: null,
    });
    expect(form.altura).toBe('');
  });

  it('valida operadora, tecnologia e status contra as listas configuradas', () => {
    const config: ErbConfig = {
      operadora: ['Nextel Brasil'],
      tecnologia: ['5G RedCap'],
      status: ['Em homologação'],
    };
    const customForm = validForm({
      operadora: 'Nextel Brasil',
      tecnologia: '5G RedCap',
      status: 'Em homologação',
    });

    const accepted = validate(customForm, config);
    expect(accepted.errors).toEqual({});
    expect(accepted.data?.operadora).toBe('Nextel Brasil');
    expect(accepted.data?.tecnologia).toBe('5G RedCap');
    expect(accepted.data?.status).toBe('Em homologação');

    // Valores padrão deixam de ser aceitos quando não estão na lista configurada.
    const rejected = validate(validForm(), config);
    expect(rejected.data).toBeNull();
    expect(rejected.errors.operadora).toBeTruthy();
    expect(rejected.errors.tecnologia).toBeTruthy();
    expect(rejected.errors.status).toBeTruthy();
  });
});
