import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AddressLookupError,
  buscarEnderecoPorCep,
  buscarEnderecoPorCoordenadas,
} from './geocoding';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function expectLookupError(promise: Promise<unknown>, code: string): Promise<AddressLookupError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AddressLookupError);
    expect((error as AddressLookupError).code).toBe(code);
    return error as AddressLookupError;
  }
  throw new Error('A consulta deveria ter falhado.');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buscarEnderecoPorCep (ViaCEP)', () => {
  it('preenche logradouro, cidade e UF a partir do CEP', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse({
        cep: '01310-100',
        logradouro: 'Avenida Paulista',
        complemento: 'de 612 a 1510 - lado par',
        localidade: 'São Paulo',
        uf: 'SP',
        erro: false,
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await buscarEnderecoPorCep('01310-100');

    expect(result).toEqual({
      logradouro: 'Avenida Paulista',
      cidade: 'São Paulo',
      uf: 'SP',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://viacep.com.br/ws/01310100/json/');
  });

  it('retorna apenas cidade e UF quando o CEP é genérico (sem logradouro)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        jsonResponse({
          logradouro: '',
          localidade: 'São Paulo',
          uf: 'SP',
          erro: false,
        })
      )
    );

    const result = await buscarEnderecoPorCep('01000-000');
    expect(result).toEqual({ cidade: 'São Paulo', uf: 'SP' });
    expect(result.logradouro).toBeUndefined();
  });

  it('rejeita CEP inválido sem chamar a rede', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expectLookupError(buscarEnderecoPorCep('01310'), 'INVALID');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('retorna NOT_FOUND quando o ViaCEP informa erro', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(jsonResponse({ erro: true })));

    const error = await expectLookupError(buscarEnderecoPorCep('99999-999'), 'NOT_FOUND');
    expect(error.message).toMatch(/CEP não encontrado/);
  });

  it('converte falha de rede em erro NETWORK amigável', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')));

    const error = await expectLookupError(buscarEnderecoPorCep('88888-888'), 'NETWORK');
    expect(error.message).toMatch(/Não foi possível consultar o serviço de endereço/);
  });

  it('converte erro HTTP em NETWORK e 404 em NOT_FOUND', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(jsonResponse({}, 404)));
    await expectLookupError(buscarEnderecoPorCep('77777-777'), 'NOT_FOUND');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(jsonResponse({}, 503)));
    await expectLookupError(buscarEnderecoPorCep('66666-666'), 'NETWORK');
  });

  it('usa cache em memória para o mesmo CEP', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ logradouro: 'Rua Cache', localidade: 'Curitiba', uf: 'PR', erro: false })
    );
    vi.stubGlobal('fetch', fetchMock);

    const first = await buscarEnderecoPorCep('80000-001');
    const second = await buscarEnderecoPorCep('80000001');
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('buscarEnderecoPorCoordenadas (Photon)', () => {
  it('mapeia rua, número, cidade, UF e CEP de um ponto com endereço', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {
              osm_key: 'amenity',
              type: 'house',
              name: 'Nosso Açaí',
              street: 'Rua Sacramento',
              housenumber: '1500',
              city: 'Campinas',
              state: 'São Paulo',
              postcode: '13010-201',
              countrycode: 'BR',
            },
          },
        ],
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await buscarEnderecoPorCoordenadas(-22.900914, -47.060526);

    expect(result).toEqual({
      logradouro: 'Rua Sacramento',
      numero: '1500',
      cidade: 'Campinas',
      uf: 'SP',
      cep: '13010-201',
    });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('https://photon.komoot.io/reverse?');
    expect(url).toContain('lat=-22.900914');
    expect(url).toContain('lon=-47.060526');
    expect(url).toContain('limit=1');
  });

  it('usa o nome da via quando o resultado é do tipo street e aceita UF já abreviada', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        jsonResponse({
          features: [
            {
              properties: {
                osm_key: 'highway',
                type: 'street',
                name: 'Avenida Paulista',
                city: 'São Paulo',
                state: 'SP',
                postcode: '01310-100',
                countrycode: 'br',
              },
            },
          ],
        })
      )
    );

    const result = await buscarEnderecoPorCoordenadas(-23.55052, -46.633308);
    expect(result).toEqual({
      logradouro: 'Avenida Paulista',
      cidade: 'São Paulo',
      uf: 'SP',
      cep: '01310-100',
    });
    expect(result.numero).toBeUndefined();
  });

  it('não usa nome de POI como logradouro quando não há rua', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        jsonResponse({
          features: [
            {
              properties: {
                osm_key: 'tourism',
                type: 'museum',
                name: 'Museu',
                city: 'São Paulo',
                state: 'São Paulo',
                countrycode: 'BR',
              },
            },
          ],
        })
      )
    );

    const result = await buscarEnderecoPorCoordenadas(-23.56001, -46.65601);
    expect(result).toEqual({ cidade: 'São Paulo', uf: 'SP' });
    expect(result.logradouro).toBeUndefined();
  });

  it('rejeita coordenadas fora do Brasil', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        jsonResponse({
          features: [
            {
              properties: {
                street: 'Broadway',
                city: 'New York',
                state: 'New York',
                countrycode: 'US',
              },
            },
          ],
        })
      )
    );

    const error = await expectLookupError(
      buscarEnderecoPorCoordenadas(40.7128, -74.006),
      'NOT_FOUND'
    );
    expect(error.message).toMatch(/Brasil/);
  });

  it('retorna NOT_FOUND quando não há resultados', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(jsonResponse({ features: [] })));

    const error = await expectLookupError(
      buscarEnderecoPorCoordenadas(-10.123456, -50.654321),
      'NOT_FOUND'
    );
    expect(error.message).toMatch(/Nenhum endereço encontrado/);
  });

  it('rejeita coordenadas inválidas sem chamar a rede', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expectLookupError(buscarEnderecoPorCoordenadas(95, -46), 'INVALID');
    await expectLookupError(buscarEnderecoPorCoordenadas(-23, 181), 'INVALID');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('usa cache em memória para o mesmo par de coordenadas', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        features: [
          {
            properties: {
              street: 'Rua Cache',
              city: 'Curitiba',
              state: 'Paraná',
              countrycode: 'BR',
            },
          },
        ],
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const first = await buscarEnderecoPorCoordenadas(-25.400001, -49.300001);
    const second = await buscarEnderecoPorCoordenadas(-25.400001, -49.300001);
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
