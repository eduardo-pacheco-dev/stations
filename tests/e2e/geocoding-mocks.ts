import type { Page } from '@playwright/test';

export interface MockReply {
  status?: number;
  body: unknown;
  delayMs?: number;
}

type ViaCepHandler = (cep: string) => MockReply;
type PhotonHandler = (latitude: number, longitude: number) => MockReply;

interface GeocodingMockOptions {
  viaCep?: ViaCepHandler;
  photon?: PhotonHandler;
}

const DEFAULT_VIA_CEP: ViaCepHandler = (cep) => {
  if (cep === '04538133') {
    return {
      body: {
        cep: '04538-133',
        logradouro: 'Avenida Brigadeiro Faria Lima',
        localidade: 'São Paulo',
        uf: 'SP',
        erro: false,
      },
    };
  }
  return { body: { erro: true } };
};

// Por padrão as coordenadas não retornam endereço nos testes existentes, para
// não sobrescrever os campos digitados manualmente.
const DEFAULT_PHOTON: PhotonHandler = () => ({ body: { features: [] } });

/**
 * Intercepta as consultas de CEP (ViaCEP) e coordenadas (Photon) para que os
 * testes de interface sejam determinísticos e não dependam de rede externa.
 */
export async function mockGeocoding(page: Page, options: GeocodingMockOptions = {}): Promise<void> {
  const viaCep = options.viaCep ?? DEFAULT_VIA_CEP;
  const photon = options.photon ?? DEFAULT_PHOTON;

  await page.route('https://viacep.com.br/**', async (route) => {
    const url = new URL(route.request().url());
    const match = /\/ws\/(\d{8})\/json/.exec(url.pathname);
    const reply = viaCep(match?.[1] ?? '');
    if (reply.delayMs) {
      await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
    }
    await route.fulfill({
      status: reply.status ?? 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(reply.body),
    });
  });

  await page.route('https://photon.komoot.io/**', async (route) => {
    const url = new URL(route.request().url());
    const latitude = Number(url.searchParams.get('lat'));
    const longitude = Number(url.searchParams.get('lon'));
    const reply = photon(latitude, longitude);
    if (reply.delayMs) {
      await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
    }
    await route.fulfill({
      status: reply.status ?? 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify(reply.body),
    });
  });
}
