import { ERB_UFS } from '../constants';

/**
 * Consultas de endereço feitas diretamente pelo navegador (sem chave de API):
 * - CEP: ViaCEP (https://viacep.com.br)
 * - Coordenadas: Photon / OpenStreetMap (https://photon.komoot.io)
 *
 * As duas APIs são públicas, aceitam CORS e são consultadas apenas quando o
 * usuário informa um CEP completo ou sai dos campos de coordenadas. Falhas de
 * rede são informadas no formulário e nunca impedem o preenchimento manual.
 */

export type AddressLookupErrorCode = 'INVALID' | 'NOT_FOUND' | 'NETWORK' | 'TIMEOUT';

export class AddressLookupError extends Error {
  code: AddressLookupErrorCode;

  constructor(code: AddressLookupErrorCode, message: string) {
    super(message);
    this.name = 'AddressLookupError';
    this.code = code;
  }
}

export interface AddressLookupResult {
  logradouro?: string;
  numero?: string;
  cidade?: string;
  uf?: string;
  cep?: string;
}

interface ViaCepResponse {
  cep?: string;
  logradouro?: string;
  localidade?: string;
  uf?: string;
  erro?: boolean | string;
}

interface PhotonProperties {
  name?: string;
  street?: string;
  housenumber?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  county?: string;
  state?: string;
  postcode?: string;
  countrycode?: string;
  osm_key?: string;
  type?: string;
}

interface PhotonResponse {
  features?: Array<{ properties?: PhotonProperties }>;
}

const LOOKUP_TIMEOUT_MS = 12000;
const UF_SET = new Set<string>(ERB_UFS);

const UF_BY_STATE: Record<string, string> = {
  acre: 'AC',
  alagoas: 'AL',
  amapa: 'AP',
  amazonas: 'AM',
  bahia: 'BA',
  ceara: 'CE',
  'distrito federal': 'DF',
  'espirito santo': 'ES',
  goias: 'GO',
  maranhao: 'MA',
  'mato grosso': 'MT',
  'mato grosso do sul': 'MS',
  'minas gerais': 'MG',
  para: 'PA',
  paraiba: 'PB',
  parana: 'PR',
  pernambuco: 'PE',
  piaui: 'PI',
  'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN',
  'rio grande do sul': 'RS',
  rondonia: 'RO',
  roraima: 'RR',
  'santa catarina': 'SC',
  'sao paulo': 'SP',
  sergipe: 'SE',
  tocantins: 'TO',
};

const cepCache = new Map<string, AddressLookupResult>();
const coordinatesCache = new Map<string, AddressLookupResult>();

function cloneResult(result: AddressLookupResult): AddressLookupResult {
  return { ...result };
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

function formatPostcode(value: unknown): string | undefined {
  const digits = onlyDigits(clean(value));
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : undefined;
}

function stripAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function ufFromState(value: unknown): string | undefined {
  const text = clean(value);
  if (!text) {
    return undefined;
  }
  const upper = text.toUpperCase();
  if (UF_SET.has(upper)) {
    return upper;
  }
  const uf = UF_BY_STATE[stripAccents(text)];
  return uf && UF_SET.has(uf) ? uf : undefined;
}

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, LOOKUP_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();

  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', forwardAbort, { once: true });
    }
  }

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!response.ok) {
      if (response.status === 404) {
        throw new AddressLookupError(
          'NOT_FOUND',
          'Endereço não encontrado para os dados informados.'
        );
      }
      throw new AddressLookupError(
        'NETWORK',
        'Não foi possível consultar o serviço de endereço agora. Preencha o endereço manualmente.'
      );
    }

    try {
      return await response.json();
    } catch {
      throw new AddressLookupError(
        'NETWORK',
        'O serviço de endereço retornou uma resposta inválida. Preencha o endereço manualmente.'
      );
    }
  } catch (error) {
    if (error instanceof AddressLookupError) {
      throw error;
    }
    if (signal?.aborted) {
      throw error;
    }
    if (timedOut) {
      throw new AddressLookupError(
        'TIMEOUT',
        'O serviço de endereço demorou para responder. Tente novamente ou preencha o endereço manualmente.'
      );
    }
    throw new AddressLookupError(
      'NETWORK',
      'Não foi possível consultar o serviço de endereço. Verifique sua conexão ou preencha o endereço manualmente.'
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

/** Busca logradouro, cidade e UF a partir de um CEP brasileiro (ViaCEP). */
export async function buscarEnderecoPorCep(
  cep: string,
  signal?: AbortSignal
): Promise<AddressLookupResult> {
  const digits = onlyDigits(cep);
  if (digits.length !== 8) {
    throw new AddressLookupError('INVALID', 'Informe um CEP válido com 8 dígitos.');
  }

  const cached = cepCache.get(digits);
  if (cached) {
    return cloneResult(cached);
  }

  const data = (await fetchJson(
    `https://viacep.com.br/ws/${digits}/json/`,
    signal
  )) as ViaCepResponse | null;

  if (!data || data.erro === true || data.erro === 'true') {
    throw new AddressLookupError(
      'NOT_FOUND',
      'CEP não encontrado. Confira os dígitos ou preencha o endereço manualmente.'
    );
  }

  const logradouro = clean(data.logradouro);
  const cidade = clean(data.localidade);
  const ufRaw = clean(data.uf).toUpperCase();
  const uf = UF_SET.has(ufRaw) ? ufRaw : undefined;

  if (!logradouro && !cidade && !uf) {
    throw new AddressLookupError(
      'NOT_FOUND',
      'CEP não encontrado. Confira os dígitos ou preencha o endereço manualmente.'
    );
  }

  const result: AddressLookupResult = {};
  if (logradouro) result.logradouro = logradouro;
  if (cidade) result.cidade = cidade;
  if (uf) result.uf = uf;
  cepCache.set(digits, cloneResult(result));
  return result;
}

/** Busca o endereço mais próximo de uma coordenada (Photon / OpenStreetMap). */
export async function buscarEnderecoPorCoordenadas(
  latitude: number,
  longitude: number,
  signal?: AbortSignal
): Promise<AddressLookupResult> {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new AddressLookupError('INVALID', 'Informe coordenadas válidas para buscar o endereço.');
  }

  const cacheKey = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
  const cached = coordinatesCache.get(cacheKey);
  if (cached) {
    return cloneResult(cached);
  }

  const url =
    'https://photon.komoot.io/reverse' +
    `?lon=${encodeURIComponent(String(longitude))}` +
    `&lat=${encodeURIComponent(String(latitude))}` +
    '&limit=1';

  const data = (await fetchJson(url, signal)) as PhotonResponse | null;
  const feature = data && Array.isArray(data.features) ? data.features[0] : undefined;
  if (!feature?.properties) {
    throw new AddressLookupError(
      'NOT_FOUND',
      'Nenhum endereço encontrado para essas coordenadas. Confira os valores ou preencha o endereço manualmente.'
    );
  }

  const props = feature.properties;
  const countryCode = clean(props.countrycode).toLowerCase();
  if (countryCode && countryCode !== 'br') {
    throw new AddressLookupError(
      'NOT_FOUND',
      'As coordenadas não correspondem a um endereço no Brasil. Confira latitude e longitude.'
    );
  }

  const isStreetName = props.type === 'street' || props.osm_key === 'highway';
  const logradouro = clean(props.street) || (isStreetName ? clean(props.name) : '');
  const numero = clean(props.housenumber);
  const cidade =
    clean(props.city) ||
    clean(props.town) ||
    clean(props.village) ||
    clean(props.municipality) ||
    clean(props.county);
  const uf = ufFromState(props.state);
  const cep = formatPostcode(props.postcode);

  if (!logradouro && !cidade && !uf) {
    throw new AddressLookupError(
      'NOT_FOUND',
      'Nenhum endereço encontrado para essas coordenadas. Confira os valores ou preencha o endereço manualmente.'
    );
  }

  const result: AddressLookupResult = {};
  if (logradouro) result.logradouro = logradouro;
  if (numero) result.numero = numero;
  if (cidade) result.cidade = cidade;
  if (uf) result.uf = uf;
  if (cep) result.cep = cep;
  coordinatesCache.set(cacheKey, cloneResult(result));
  return result;
}
