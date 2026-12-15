export type CoordinateAxis = 'lat' | 'lng';

export type CoordinateFormat = 'decimal' | 'dms';

export interface ParsedCoordinate {
  /** Valor em graus decimais (formato usado na persistência). */
  value: number;
  /** Formato detectado na entrada do usuário. */
  format: CoordinateFormat;
}

const NUMERIC = /^\d+(?:[.,]\d+)?$/;
const INTEGER = /^\d+$/;

function toNumber(token: string): number {
  return Number(token.replace(',', '.'));
}

function isWithinRange(value: number, axis: CoordinateAxis): boolean {
  const limit = axis === 'lat' ? 90 : 180;
  return Number.isFinite(value) && value >= -limit && value <= limit;
}

function normalizeText(value: string): string {
  return value
    .replace(/\u00a0/g, ' ')
    .replace(/[º]/g, '°')
    .replace(/[’‘′]/g, "'")
    .replace(/[”“″]/g, '"')
    .trim()
    .replace(/\s+/g, ' ');
}

function allowedHemispheres(axis: CoordinateAxis): string[] {
  // O = Oeste e L = Leste são aceitos além de W/E.
  return axis === 'lat' ? ['N', 'S'] : ['E', 'W', 'O', 'L'];
}

function hemisphereSign(hemisphere: string): number {
  return hemisphere === 'S' || hemisphere === 'W' || hemisphere === 'O' ? -1 : 1;
}

/**
 * Interpreta latitude/longitude em graus decimais ou graus/minutos/segundos.
 *
 * Exemplos aceitos:
 * - Decimal: `-23,5505`, `-23.5505`, `23.5505 S`
 * - Graus:   `-23° 33' 1,8"`, `23°33'1.8"S`, `23 33 1.8 S`, `23:33:1.8`
 * - Graus/minutos decimais: `-23° 33.03'`, `-23°33,5'`
 *
 * Retorna null quando o texto é inválido, contraditório ou está fora do
 * intervalo permitido (latitude −90…90, longitude −180…180).
 */
export function parseCoordinate(value: string, axis: CoordinateAxis): ParsedCoordinate | null {
  let text = normalizeText(value);
  if (text === '' || text === '+' || text === '-') {
    return null;
  }

  // Hemisfério no início (ex.: "S 23°33'") ou no fim (ex.: "23°33' S").
  let hemisphere: string | null = null;
  const leading = /^([NSEWOL])\s*/i.exec(text);
  if (leading) {
    hemisphere = leading[1].toUpperCase();
    text = text.slice(leading[0].length).trim();
  } else {
    const trailing = /\s*([NSEWOL])\s*$/i.exec(text);
    if (trailing) {
      hemisphere = trailing[1].toUpperCase();
      text = text.slice(0, trailing.index).trim();
    }
  }

  if (hemisphere !== null && !allowedHemispheres(axis).includes(hemisphere)) {
    return null;
  }

  // Sinal explícito (+/−) antes do primeiro número.
  let explicitSign: number | null = null;
  if (text.startsWith('+')) {
    explicitSign = 1;
    text = text.slice(1).trim();
  } else if (text.startsWith('-')) {
    explicitSign = -1;
    text = text.slice(1).trim();
  }

  if (text === '') {
    return null;
  }

  const fromHemisphere = hemisphere ? hemisphereSign(hemisphere) : null;
  if (explicitSign !== null && fromHemisphere !== null && explicitSign !== fromHemisphere) {
    // Ex.: "-23° N" ou "+23° S" — sinal e hemisfério se contradizem.
    return null;
  }
  const sign = fromHemisphere ?? explicitSign ?? 1;

  const finish = (magnitude: number, format: CoordinateFormat): ParsedCoordinate | null => {
    const signed = sign * magnitude;
    if (!isWithinRange(signed, axis)) {
      return null;
    }
    return { value: Object.is(signed, -0) ? 0 : signed, format };
  };

  // Caso 1: há símbolo de grau (ex.: "-23° 33' 1,8\"").
  if (text.includes('°')) {
    const degreeParts = text.split('°');
    if (degreeParts.length !== 2) {
      return null;
    }
    const degreesText = degreeParts[0].trim();
    if (!NUMERIC.test(degreesText)) {
      return null;
    }
    const rest = degreeParts[1].replace(/['"]/g, ' ').replace(/\s+/g, ' ').trim();
    if (rest === '') {
      // Apenas graus (pode ser decimal, ex.: "-23,5°").
      return finish(toNumber(degreesText), 'dms');
    }
    if (!INTEGER.test(degreesText)) {
      return null;
    }
    const tokens = rest.split(' ');
    if (tokens.length > 2 || !tokens.every((token) => NUMERIC.test(token))) {
      return null;
    }
    const minutes = tokens[0] !== undefined ? toNumber(tokens[0]) : 0;
    const seconds = tokens[1] !== undefined ? toNumber(tokens[1]) : 0;
    if (minutes >= 60 || seconds >= 60) {
      return null;
    }
    return finish(toNumber(degreesText) + minutes / 60 + seconds / 3600, 'dms');
  }

  // Caso 2: sem "°", mas com separadores de DMS ("'", '"', ":", espaços).
  if (/['":\s]/.test(text)) {
    const tokens = text
      .replace(/['"]/g, ' ')
      .replace(/:/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean);
    if (tokens.length < 2 || tokens.length > 3 || !tokens.every((token) => NUMERIC.test(token))) {
      return null;
    }
    if (!INTEGER.test(tokens[0])) {
      return null;
    }
    const minutes = toNumber(tokens[1]);
    const seconds = tokens[2] !== undefined ? toNumber(tokens[2]) : 0;
    if (minutes >= 60 || seconds >= 60) {
      return null;
    }
    return finish(toNumber(tokens[0]) + minutes / 60 + seconds / 3600, 'dms');
  }

  // Caso 3: graus decimais (ex.: "-23,5505", "23.5505").
  if (!NUMERIC.test(text)) {
    return null;
  }
  return finish(toNumber(text), 'decimal');
}

/** Retorna apenas o valor em graus decimais, ou null se a entrada for inválida. */
export function parseCoordinateInput(value: string, axis: CoordinateAxis): number | null {
  return parseCoordinate(value, axis)?.value ?? null;
}

/** Formata graus decimais no padrão brasileiro (ex.: "-23,550500°"). */
export function formatDecimalDegrees(value: number): string {
  return `${value.toFixed(6).replace('.', ',')}°`;
}

/**
 * Converte graus decimais para graus, minutos e segundos com hemisfério.
 * Ex.: `-23.561684` (latitude) → `23° 33' 42,062" S`.
 */
export function formatCoordinateDms(
  value: number,
  axis: CoordinateAxis,
  compact = false
): string {
  const negative = value < 0;
  const absolute = Math.abs(value);
  let degrees = Math.floor(absolute);
  let minutes = Math.floor((absolute - degrees) * 60);
  let seconds = Math.round(((absolute - degrees) * 60 - minutes) * 60 * 1000) / 1000;

  if (seconds >= 60) {
    seconds -= 60;
    minutes += 1;
  }
  if (minutes >= 60) {
    minutes -= 60;
    degrees += 1;
  }

  const [secondsInteger, secondsFraction] = String(seconds).split('.');
  const secondsText = `${secondsInteger.padStart(2, '0')}${secondsFraction ? `,${secondsFraction}` : ''}`;
  const minutesText = String(minutes).padStart(2, '0');
  const hemisphere =
    axis === 'lat' ? (negative ? 'S' : 'N') : negative ? 'W' : 'E';

  if (compact) {
    return `${degrees}°${minutesText}'${secondsText}"${hemisphere}`;
  }
  return `${degrees}° ${minutesText}' ${secondsText}" ${hemisphere}`;
}

/**
 * Texto de apoio exibido sob o campo de coordenada: mostra a conversão para o
 * formato oposto (decimal ↔ graus) ou uma dica quando vazio/inválido.
 */
export function coordinateHelperText(value: string, axis: CoordinateAxis): string {
  if (value.trim() === '') {
    return axis === 'lat'
      ? 'Entre -90 e 90. Aceita decimal ou graus.'
      : 'Entre -180 e 180. Aceita decimal ou graus.';
  }
  const parsed = parseCoordinate(value, axis);
  if (!parsed) {
    return axis === 'lat'
      ? 'Ex.: -23,5505 ou 23°33\'1,8"S'
      : 'Ex.: -46,6333 ou 46°37\'59,9"W';
  }
  return parsed.format === 'dms'
    ? `Decimal: ${formatDecimalDegrees(parsed.value)}`
    : `Graus: ${formatCoordinateDms(parsed.value, axis, true)}`;
}
