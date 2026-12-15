import { ERB_TIPOS_ESTRUTURA, ERB_UFS } from '../constants';
import { parseCoordinateInput } from './coordinates';
import type {
  ErbConfig,
  ErbFormErrors,
  ErbFormValues,
  ErbInput,
  ErbRecord,
} from '../types';

export interface ValidationResult {
  errors: ErbFormErrors;
  data: ErbInput | null;
}

function isOneOf(options: readonly string[], value: string): boolean {
  return options.includes(value);
}

/** Converte texto decimal (vírgula ou ponto) em número; retorna null se inválido. */
export function parseDecimalInput(value: string): number | null {
  const text = value.trim();
  if (text === '') {
    return null;
  }
  let normalized = text;
  if (text.includes(',')) {
    if (text.includes('.')) {
      return null;
    }
    normalized = text.replace(',', '.');
  }
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(normalized)) {
    return null;
  }
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

/** Valida uma data no formato aaaa-mm-dd (incluindo anos bissextos). */
export function isValidDateOnly(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2200) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function formatCepInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 5) {
    return digits;
  }
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Valida e normaliza os valores do formulário.
 * As regras espelham a validação do backend (apps-script/Code.gs); operadoras,
 * tecnologias e status são validados contra as listas configuradas.
 */
export function validateErbForm(values: ErbFormValues, config: ErbConfig): ValidationResult {
  const errors: ErbFormErrors = {};

  const text = (field: keyof ErbFormValues) => {
    const raw = values[field] ?? '';
    const normalized =
      field === 'observacoes'
        ? raw
            .replace(/\r\n?/g, '\n')
            .replace(/[ \t]+/g, ' ')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
        : raw.replace(/\s+/g, ' ').trim();
    return normalized;
  };

  const siteId = text('siteId');
  if (!siteId) {
    errors.siteId = 'Site ID é obrigatório.';
  } else if (siteId.length > 100) {
    errors.siteId = 'Site ID deve ter no máximo 100 caracteres.';
  }

  const endId = text('endId');
  if (!endId) {
    errors.endId = 'End ID é obrigatório.';
  } else if (endId.length > 100) {
    errors.endId = 'End ID deve ter no máximo 100 caracteres.';
  }

  const operadora = text('operadora');
  if (!operadora) {
    errors.operadora = 'Operadora é obrigatória.';
  } else if (!isOneOf(config.operadora, operadora)) {
    errors.operadora = 'Selecione uma opção válida para operadora.';
  }

  const tecnologia = text('tecnologia');
  if (!tecnologia) {
    errors.tecnologia = 'Tecnologia é obrigatória.';
  } else if (!isOneOf(config.tecnologia, tecnologia)) {
    errors.tecnologia = 'Selecione uma opção válida para tecnologia.';
  }

  const status = text('status');
  if (!status) {
    errors.status = 'Status é obrigatório.';
  } else if (!isOneOf(config.status, status)) {
    errors.status = 'Selecione uma opção válida para status.';
  }

  const detentora = text('detentora');
  if (detentora.length > 100) {
    errors.detentora = 'Detentora deve ter no máximo 100 caracteres.';
  }

  const idDetentora = text('idDetentora');
  if (idDetentora.length > 60) {
    errors.idDetentora = 'ID Detentora deve ter no máximo 60 caracteres.';
  }

  const logradouro = text('logradouro');
  if (!logradouro) {
    errors.logradouro = 'Logradouro é obrigatório.';
  } else if (logradouro.length > 150) {
    errors.logradouro = 'Logradouro deve ter no máximo 150 caracteres.';
  }

  const numero = text('numero');
  if (numero.length > 20) {
    errors.numero = 'Número deve ter no máximo 20 caracteres.';
  }

  const cidade = text('cidade');
  if (!cidade) {
    errors.cidade = 'Cidade é obrigatória.';
  } else if (cidade.length > 80) {
    errors.cidade = 'Cidade deve ter no máximo 80 caracteres.';
  }

  const uf = text('uf').toUpperCase();
  if (!uf) {
    errors.uf = 'UF é obrigatória.';
  } else if (!isOneOf(ERB_UFS, uf)) {
    errors.uf = 'Selecione uma opção válida para UF.';
  }

  const tipoEstrutura = text('tipoEstrutura');
  if (!tipoEstrutura) {
    errors.tipoEstrutura = 'Tipo de estrutura é obrigatório.';
  } else if (!isOneOf(ERB_TIPOS_ESTRUTURA, tipoEstrutura)) {
    errors.tipoEstrutura = 'Selecione uma opção válida para tipo de estrutura.';
  }

  let cep = '';
  const cepRaw = text('cep');
  if (cepRaw !== '') {
    const cepDigits = cepRaw.replace(/\D/g, '');
    if (cepDigits.length !== 8) {
      errors.cep = 'Informe um CEP válido com 8 dígitos.';
    } else {
      cep = `${cepDigits.slice(0, 5)}-${cepDigits.slice(5)}`;
    }
  }

  let latitude: number | null = null;
  const latitudeRaw = values.latitude ?? '';
  if (latitudeRaw.trim() === '') {
    errors.latitude = 'Latitude é obrigatória.';
  } else {
    const parsed = parseCoordinateInput(latitudeRaw, 'lat');
    if (parsed === null) {
      errors.latitude = 'Informe uma latitude válida em decimal ou graus (entre -90 e 90).';
    } else {
      latitude = roundTo(parsed, 6);
    }
  }

  let longitude: number | null = null;
  const longitudeRaw = values.longitude ?? '';
  if (longitudeRaw.trim() === '') {
    errors.longitude = 'Longitude é obrigatória.';
  } else {
    const parsed = parseCoordinateInput(longitudeRaw, 'lng');
    if (parsed === null) {
      errors.longitude = 'Informe uma longitude válida em decimal ou graus (entre -180 e 180).';
    } else {
      longitude = roundTo(parsed, 6);
    }
  }

  let altura: number | null = null;
  const alturaRaw = (values.altura ?? '').trim();
  if (alturaRaw !== '') {
    const parsed = parseDecimalInput(alturaRaw);
    if (parsed === null) {
      errors.altura = 'Informe uma altura válida em metros.';
    } else if (parsed <= 0 || parsed > 300) {
      errors.altura = 'A altura deve ser maior que 0 e no máximo 300 metros.';
    } else {
      altura = roundTo(parsed, 1);
    }
  }

  const bandas = text('bandas');
  if (bandas.length > 120) {
    errors.bandas = 'Bandas deve ter no máximo 120 caracteres.';
  }

  const observacoes = text('observacoes');
  if (observacoes.length > 1000) {
    errors.observacoes = 'Observações deve ter no máximo 1000 caracteres.';
  }

  const dataAtivacao = text('dataAtivacao');
  if (dataAtivacao !== '' && !isValidDateOnly(dataAtivacao)) {
    errors.dataAtivacao = 'Informe uma data de ativação válida.';
  }

  if (Object.keys(errors).length > 0 || latitude === null || longitude === null) {
    return { errors, data: null };
  }

  return {
    errors: {},
    data: {
      siteId,
      endId,
      operadora,
      tecnologia,
      status,
      detentora,
      idDetentora,
      logradouro,
      numero,
      cidade,
      uf,
      cep,
      latitude,
      longitude,
      tipoEstrutura,
      altura,
      bandas,
      dataAtivacao,
      observacoes,
    },
  };
}

/** Converte um registro persistido nos valores textuais do formulário. */
export function recordToFormValues(record: ErbRecord): ErbFormValues {
  return {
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
    latitude: String(record.latitude),
    longitude: String(record.longitude),
    tipoEstrutura: record.tipoEstrutura,
    altura: record.altura === null ? '' : String(record.altura),
    bandas: record.bandas,
    dataAtivacao: record.dataAtivacao,
    observacoes: record.observacoes,
  };
}

/** Cria valores iniciais independentes (sem compartilhar referência). */
export function createEmptyFormValues(): ErbFormValues {
  return {
    siteId: '',
    endId: '',
    operadora: '',
    tecnologia: '',
    status: '',
    detentora: '',
    idDetentora: '',
    logradouro: '',
    numero: '',
    cidade: '',
    uf: '',
    cep: '',
    latitude: '',
    longitude: '',
    tipoEstrutura: '',
    altura: '',
    bandas: '',
    dataAtivacao: '',
    observacoes: '',
  };
}
