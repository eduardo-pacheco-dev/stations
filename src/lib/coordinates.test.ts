import { describe, expect, it } from 'vitest';
import {
  coordinateHelperText,
  formatCoordinateDms,
  formatDecimalDegrees,
  parseCoordinate,
  parseCoordinateInput,
} from './coordinates';

describe('parseCoordinate — graus decimais', () => {
  it('aceita vírgula ou ponto, sinal explícito e hemisfério', () => {
    expect(parseCoordinate('-23,5505', 'lat')).toEqual({ value: -23.5505, format: 'decimal' });
    expect(parseCoordinate('-23.5505', 'lat')).toEqual({ value: -23.5505, format: 'decimal' });
    expect(parseCoordinate('+12.5', 'lat')).toEqual({ value: 12.5, format: 'decimal' });
    expect(parseCoordinate('23.5505 S', 'lat')).toEqual({ value: -23.5505, format: 'decimal' });
    expect(parseCoordinate('S 23,5505', 'lat')).toEqual({ value: -23.5505, format: 'decimal' });
    expect(parseCoordinate('46,6333 W', 'lng')).toEqual({ value: -46.6333, format: 'decimal' });
    expect(parseCoordinate('46,6333 O', 'lng')).toEqual({ value: -46.6333, format: 'decimal' });
    expect(parseCoordinate('46,6333 L', 'lng')).toEqual({ value: 46.6333, format: 'decimal' });
    expect(parseCoordinate('46,6333 E', 'lng')).toEqual({ value: 46.6333, format: 'decimal' });
  });

  it('normaliza zero negativo e aceita os limites exatos', () => {
    expect(parseCoordinateInput('-0', 'lat')).toBe(0);
    expect(parseCoordinateInput('-0,0', 'lat')).toBe(0);
    expect(parseCoordinateInput('90', 'lat')).toBe(90);
    expect(parseCoordinateInput('-90', 'lat')).toBe(-90);
    expect(parseCoordinateInput('180', 'lng')).toBe(180);
    expect(parseCoordinateInput('-180', 'lng')).toBe(-180);
  });

  it('rejeita valores fora do intervalo, vazios e textos inválidos', () => {
    for (const invalid of ['', '   ', '-', '+', 'abc', '90.0001', '-90.0001']) {
      expect(parseCoordinate(invalid, 'lat')).toBeNull();
    }
    for (const invalid of ['180.0001', '-180.0001', '1.234,56', '1e3']) {
      expect(parseCoordinate(invalid, 'lng')).toBeNull();
    }
  });

  it('rejeita hemisfério incompatível com o eixo e sinais contraditórios', () => {
    expect(parseCoordinate('23 N', 'lng')).toBeNull();
    expect(parseCoordinate('46 E', 'lat')).toBeNull();
    expect(parseCoordinate('23° S', 'lng')).toBeNull();
    expect(parseCoordinate('-23° N', 'lat')).toBeNull();
    expect(parseCoordinate('+23° S', 'lat')).toBeNull();
    expect(parseCoordinate('-46° E', 'lng')).toBeNull();
  });
});

describe('parseCoordinate — graus, minutos e segundos', () => {
  it('converte DMS com símbolos, espaços, aspas e hemisfério no fim', () => {
    const expected = -23.5505;
    for (const input of [
      '-23° 33\' 1,8"',
      '-23°33\'1.8"',
      '23° 33\' 1,8" S',
      '23°33\'1.8"S',
      'S 23° 33\' 1,8"',
    ]) {
      const parsed = parseCoordinate(input, 'lat');
      expect(parsed, input).not.toBeNull();
      expect(parsed?.format, input).toBe('dms');
      expect(parsed?.value, input).toBeCloseTo(expected, 8);
    }
  });

  it('aceita formatos sem o símbolo de grau (espaços, aspas simples, dois-pontos e hemisfério)', () => {
    for (const input of ['23 33 1.8 S', '23 33\' 1.8" S', '-23:33:1.8', '23:33:1.8 S']) {
      expect(parseCoordinateInput(input, 'lat'), input).toBeCloseTo(-23.5505, 8);
    }
  });

  it('aceita graus/minutos decimais e graus com símbolo', () => {
    expect(parseCoordinateInput('-23° 33.03\'', 'lat')).toBeCloseTo(-23.5505, 8);
    expect(parseCoordinateInput('-23°33,5\'', 'lat')).toBeCloseTo(-23 + -(33.5 / 60), 8);
    expect(parseCoordinateInput('-23°', 'lat')).toBe(-23);
    expect(parseCoordinateInput('23,5°', 'lat')).toBe(23.5);
    expect(parseCoordinateInput('23,5° S', 'lat')).toBe(-23.5);
  });

  it('normaliza símbolos tipográficos (º, ’, ”)', () => {
    expect(parseCoordinateInput('23º 33’ 1,8” S', 'lat')).toBeCloseTo(-23.5505, 8);
  });

  it('converte longitudes em graus com W/O (oeste) e E/L (leste)', () => {
    const base = 46 + 39 / 60 + 21.532 / 3600;
    expect(parseCoordinateInput('46° 39\' 21,532" W', 'lng')).toBeCloseTo(-base, 8);
    expect(parseCoordinateInput('46° 39\' 21,532" O', 'lng')).toBeCloseTo(-base, 8);
    expect(parseCoordinateInput('46° 39\' 21,532" E', 'lng')).toBeCloseTo(base, 8);
    expect(parseCoordinateInput('46° 39\' 21,532" L', 'lng')).toBeCloseTo(base, 8);
  });

  it('aceita os limites exatos em DMS e rejeita valores acima deles', () => {
    expect(parseCoordinateInput('90° 00\' 00" S', 'lat')).toBe(-90);
    expect(parseCoordinateInput('90° 00\' 00" N', 'lat')).toBe(90);
    expect(parseCoordinateInput('180° 00\' 00" W', 'lng')).toBe(-180);
    expect(parseCoordinate('90° 00\' 00,1" N', 'lat')).toBeNull();
    expect(parseCoordinate('180° 00\' 00,1" E', 'lng')).toBeNull();
  });

  it('rejeita minutos/segundos inválidos e estruturas malformadas', () => {
    for (const invalid of [
      '23° 60\' 00"',
      '23° 59\' 60"',
      '23° -1\' 00"',
      '23° 33\' 1,8" extra',
      '23° 33° 10\'',
      '23,5° 10\'',
      '23,5 10 20',
      '23:70:00',
      '23 33 1 2',
      '° 33\'',
    ]) {
      expect(parseCoordinate(invalid, 'lat'), invalid).toBeNull();
    }
  });
});

describe('formatação e texto de apoio', () => {
  it('formata graus decimais no padrão brasileiro', () => {
    expect(formatDecimalDegrees(-23.561684)).toBe('-23,561684°');
    expect(formatDecimalDegrees(0)).toBe('0,000000°');
  });

  it('converte graus decimais para DMS com hemisfério e precisão de milésimos de segundo', () => {
    expect(formatCoordinateDms(-23.561684, 'lat')).toBe('23° 33\' 42,062" S');
    expect(formatCoordinateDms(-46.655981, 'lng')).toBe('46° 39\' 21,532" W');
    expect(formatCoordinateDms(12.5, 'lat')).toBe('12° 30\' 00" N');
    expect(formatCoordinateDms(46.6333, 'lng')).toBe('46° 37\' 59,88" E');
    expect(formatCoordinateDms(0, 'lat')).toBe('0° 00\' 00" N');
    expect(formatCoordinateDms(0, 'lng')).toBe('0° 00\' 00" E');
    expect(formatCoordinateDms(-23.561684, 'lat', true)).toBe('23°33\'42,062"S');
  });

  it('arredonda segundos e propaga o transporte para minutos/graus', () => {
    expect(formatCoordinateDms(-12.999999999, 'lat')).toBe('13° 00\' 00" S');
    expect(formatCoordinateDms(-29.999999999, 'lng')).toBe('30° 00\' 00" W');
  });

  it('faz ida e volta DMS → decimal → DMS com precisão de ~0,1 m', () => {
    for (const [value, axis] of [
      [-23.561684, 'lat'],
      [-46.655981, 'lng'],
      [38.722252, 'lat'],
      [9.139337, 'lng'],
      [-8.053333, 'lat'],
      [-34.881111, 'lng'],
    ] as const) {
      const dms = formatCoordinateDms(value, axis);
      const parsed = parseCoordinateInput(dms, axis);
      expect(parsed).not.toBeNull();
      expect(Math.abs((parsed ?? 0) - value)).toBeLessThan(0.000001);
    }
  });

  it('exibe a conversão para o formato oposto no texto de apoio', () => {
    expect(coordinateHelperText('', 'lat')).toBe('Entre -90 e 90. Aceita decimal ou graus.');
    expect(coordinateHelperText('', 'lng')).toBe('Entre -180 e 180. Aceita decimal ou graus.');
    expect(coordinateHelperText('-23,561684', 'lat')).toBe('Graus: 23°33\'42,062"S');
    expect(coordinateHelperText('23°33\'42,062"S', 'lat')).toBe('Decimal: -23,561684°');
    expect(coordinateHelperText('-46,655981', 'lng')).toBe('Graus: 46°39\'21,532"W');
    expect(coordinateHelperText('46°39\'21,532"W', 'lng')).toBe('Decimal: -46,655981°');
    expect(coordinateHelperText('abc', 'lat')).toBe('Ex.: -23,5505 ou 23°33\'1,8"S');
    expect(coordinateHelperText('abc', 'lng')).toBe('Ex.: -46,6333 ou 46°37\'59,9"W');
  });
});
