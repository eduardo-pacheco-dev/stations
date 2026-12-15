import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mockGeocoding } from './geocoding-mocks';

const FORM = '#erb-form-modal';

async function openCleanForm(page: Page) {
  await page.goto('/');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
  await page.getByRole('button', { name: 'Nova ERB' }).click();
  await expect(page.locator(FORM)).toBeVisible();
}

async function choose(page: Page, id: string, option: string) {
  await page.locator(`#${id}`).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.describe('Busca automática de endereço', () => {
  test('CEP completo preenche logradouro, cidade e UF (ViaCEP)', async ({ page }) => {
    await mockGeocoding(page, {
      viaCep: (cep) =>
        cep === '01310100'
          ? {
              delayMs: 250,
              body: {
                cep: '01310-100',
                logradouro: 'Avenida Paulista',
                localidade: 'São Paulo',
                uf: 'SP',
                erro: false,
              },
            }
          : { body: { erro: true } },
    });
    await openCleanForm(page);

    await expect(page.locator('.erb-lookup--hint').filter({ hasText: 'Digite um CEP válido' })).toBeVisible();

    // Um logradouro digitado antes é substituído pelo endereço do CEP.
    await page.locator('#erb-logradouro').fill('Rua Antiga');
    await page.locator('#erb-cep').pressSequentially('01310100', { delay: 15 });
    await expect(page.locator('#erb-cep')).toHaveValue('01310-100');

    const loading = page.locator('.erb-lookup--loading');
    await expect(loading).toContainText('Buscando endereço pelo CEP...');
    await expect(page.locator('.erb-lookup--success')).toContainText('Endereço preenchido pelo CEP.');

    await expect(page.locator('#erb-logradouro')).toHaveValue('Avenida Paulista');
    await expect(page.locator('#erb-cidade')).toHaveValue('São Paulo');
    await expect(page.locator('#erb-uf')).toContainText('SP');
    await expect(page.locator('#erb-cep')).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('CEP genérico preenche cidade/UF sem apagar o logradouro e CEP inexistente exibe aviso', async ({ page }) => {
    await mockGeocoding(page, {
      viaCep: (cep) => {
        if (cep === '01000000') {
          return {
            body: { logradouro: '', localidade: 'São Paulo', uf: 'SP', erro: false },
          };
        }
        return { body: { erro: true } };
      },
    });
    await openCleanForm(page);

    await page.locator('#erb-logradouro').fill('Rua Mantida');
    await page.locator('#erb-cep').fill('01000000');
    await expect(page.locator('.erb-lookup--success')).toContainText(
      'Cidade e UF preenchidas pelo CEP. Informe o logradouro.'
    );
    await expect(page.locator('#erb-logradouro')).toHaveValue('Rua Mantida');
    await expect(page.locator('#erb-cidade')).toHaveValue('São Paulo');
    await expect(page.locator('#erb-uf')).toContainText('SP');

    await page.locator('#erb-cep').fill('99999999');
    await expect(page.locator('.erb-lookup--error')).toContainText('CEP não encontrado.');
    await expect(page.locator('#erb-logradouro')).toHaveValue('Rua Mantida');
    await expect(page.locator('#erb-cidade')).toHaveValue('São Paulo');
    await expect(page.locator('#erb-cep')).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('coordenadas preenchem o endereço ao sair do campo (Photon), preservando o número digitado', async ({ page }) => {
    await mockGeocoding(page, {
      photon: (latitude, longitude) => {
        if (Math.abs(latitude - -22.900914) < 1e-6 && Math.abs(longitude - -47.060526) < 1e-6) {
          return {
            delayMs: 250,
            body: {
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
            },
          };
        }
        return { body: { features: [] } };
      },
    });
    await openCleanForm(page);

    await expect(page.locator('.erb-lookup--hint').filter({ hasText: 'Ao sair de latitude' })).toBeVisible();

    // Número já informado pelo usuário não é sobrescrito pelo housenumber.
    await page.locator('#erb-numero').fill('s/n');
    await page.locator('#erb-latitude').fill('-22,900914');
    await page.locator('#erb-longitude').fill('-47,060526');
    await page.locator('#erb-longitude').press('Tab');

    await expect(page.locator('.erb-lookup--loading')).toContainText(
      'Buscando endereço pelas coordenadas...'
    );
    await expect(page.locator('.erb-lookup--success')).toContainText(
      'Endereço preenchido pelas coordenadas.'
    );

    await expect(page.locator('#erb-logradouro')).toHaveValue('Rua Sacramento');
    await expect(page.locator('#erb-numero')).toHaveValue('s/n');
    await expect(page.locator('#erb-cidade')).toHaveValue('Campinas');
    await expect(page.locator('#erb-uf')).toContainText('SP');
    await expect(page.locator('#erb-cep')).toHaveValue('13010-201');
    await expect(page.locator('#erb-latitude')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#erb-longitude')).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('coordenadas fora do Brasil exibem aviso e não alteram o endereço digitado', async ({ page }) => {
    await mockGeocoding(page, {
      photon: () => ({
        body: {
          features: [
            {
              properties: {
                street: 'Broadway',
                city: 'New York',
                state: 'New York',
                postcode: '10004',
                countrycode: 'US',
              },
            },
          ],
        },
      }),
    });
    await openCleanForm(page);

    await page.locator('#erb-logradouro').fill('Rua Manual');
    await page.locator('#erb-latitude').fill('40,7128');
    await page.locator('#erb-longitude').fill('-74,006');
    await page.locator('#erb-longitude').press('Tab');

    await expect(page.locator('.erb-lookup--error')).toContainText(
      'As coordenadas não correspondem a um endereço no Brasil.'
    );
    await expect(page.locator('#erb-logradouro')).toHaveValue('Rua Manual');
    await expect(page.locator('#erb-cidade')).toHaveValue('');
    await expect(page.locator('#erb-latitude')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#erb-longitude')).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('uma consulta de CEP antiga é cancelada quando o CEP muda durante a busca', async ({ page }) => {
    await mockGeocoding(page, {
      viaCep: (cep) => {
        if (cep === '11111111') {
          return {
            delayMs: 900,
            body: { logradouro: 'Rua Lenta', localidade: 'Cidade Lenta', uf: 'SP', erro: false },
          };
        }
        if (cep === '22222222') {
          return {
            delayMs: 50,
            body: { logradouro: 'Rua Rápida', localidade: 'Cidade Rápida', uf: 'RJ', erro: false },
          };
        }
        return { body: { erro: true } };
      },
    });
    await openCleanForm(page);

    await page.locator('#erb-cep').fill('11111111');
    await page.waitForTimeout(550); // primeira busca já está em andamento
    await page.locator('#erb-cep').fill('22222222');

    await expect(page.locator('.erb-lookup--success')).toContainText('Endereço preenchido pelo CEP.');
    await expect(page.locator('#erb-logradouro')).toHaveValue('Rua Rápida');
    await expect(page.locator('#erb-cidade')).toHaveValue('Cidade Rápida');
    await expect(page.locator('#erb-uf')).toContainText('RJ');

    // Mesmo depois que a primeira requisição terminaria, o resultado antigo é ignorado.
    await page.waitForTimeout(800);
    await expect(page.locator('#erb-logradouro')).toHaveValue('Rua Rápida');
    await expect(page.locator('#erb-cidade')).toHaveValue('Cidade Rápida');
  });

  test('aceita coordenadas em graus, mostra a equivalência decimal e salva/exibe nos dois formatos', async ({ page }) => {
    await mockGeocoding(page, {
      photon: (latitude, longitude) => {
        if (Math.abs(latitude - -22.900914) < 1e-5 && Math.abs(longitude - -47.060526) < 1e-5) {
          return {
            body: {
              features: [
                {
                  properties: {
                    osm_key: 'highway',
                    type: 'street',
                    name: 'Rua Sacramento',
                    city: 'Campinas',
                    state: 'São Paulo',
                    postcode: '13010-201',
                    countrycode: 'BR',
                  },
                },
              ],
            },
          };
        }
        return { body: { features: [] } };
      },
    });
    await openCleanForm(page);

    await page.locator('#erb-latitude').fill("-22° 54' 3,29\"");
    await expect(page.locator('.erb-form').getByText('Decimal: -22,900914°', { exact: true })).toBeVisible();
    await page.locator('#erb-numero').fill('250');
    await page.locator('#erb-longitude').fill("47° 03' 37,89\" O");
    await expect(page.locator('.erb-form').getByText('Decimal: -47,060525°', { exact: true })).toBeVisible();
    await page.locator('#erb-longitude').press('Tab');

    // A busca reversa usa os valores convertidos em graus decimais.
    await expect(page.locator('.erb-lookup--success')).toContainText(
      'Endereço preenchido pelas coordenadas.'
    );
    await expect(page.locator('#erb-logradouro')).toHaveValue('Rua Sacramento');
    await expect(page.locator('#erb-cidade')).toHaveValue('Campinas');
    await expect(page.locator('#erb-uf')).toContainText('SP');
    await expect(page.locator('#erb-cep')).toHaveValue('13010-201');
    await expect(page.locator('#erb-numero')).toHaveValue('250');

    // Os campos mantêm o formato digitado em graus.
    await expect(page.locator('#erb-latitude')).toHaveValue("-22° 54' 3,29\"");
    await expect(page.locator('#erb-longitude')).toHaveValue("47° 03' 37,89\" O");

    await page.locator('#erb-siteId').fill('SPO-0500');
    await page.locator('#erb-endId').fill('END-0500');
    await choose(page, 'erb-operadora', 'Vivo');
    await choose(page, 'erb-tecnologia', '4G LTE');
    await choose(page, 'erb-status', 'Ativa');
    await choose(page, 'erb-tipoEstrutura', 'Torre');

    await page.locator(FORM).getByRole('button', { name: 'Cadastrar ERB' }).click();
    await expect(page.locator(FORM)).toHaveCount(0);
    await expect(page.locator('.erb-table tbody tr').first()).toContainText('SPO-0500');

    // Página de detalhes exibe graus decimais e graus/minutos/segundos.
    await page.locator('.erb-table tbody tr').first().locator('.erb-name-link').click();
    const details = page.locator('#erb-details-page');
    await expect(details).toBeVisible();
    await expect(details).toContainText('Latitude');
    await expect(details).toContainText('-22,900914°');
    await expect(details).toContainText('22° 54\' 03,29" S');
    await expect(details).toContainText('Longitude');
    await expect(details).toContainText('-47,060525°');
    await expect(details).toContainText('47° 03\' 37,89" W');
  });

  test('falha no serviço de endereço exibe aviso e não bloqueia o cadastro manual', async ({ page }) => {
    await mockGeocoding(page, {
      viaCep: () => ({ status: 503, body: {} }),
      photon: () => ({ status: 503, body: {} }),
    });
    await openCleanForm(page);

    await page.locator('#erb-siteId').fill('SPO-0400');
    await page.locator('#erb-endId').fill('END-0400');
    await choose(page, 'erb-operadora', 'Vivo');
    await choose(page, 'erb-tecnologia', '4G LTE');
    await choose(page, 'erb-status', 'Ativa');

    await page.locator('#erb-cep').fill('01310100');
    await expect(page.locator('.erb-lookup--error')).toContainText(
      'Não foi possível consultar o serviço de endereço agora.'
    );

    await page.locator('#erb-logradouro').fill('Avenida Paulista');
    await page.locator('#erb-numero').fill('1578');
    await page.locator('#erb-cidade').fill('São Paulo');
    await choose(page, 'erb-uf', 'SP');
    await page.locator('#erb-latitude').fill('-23,561684');
    await page.locator('#erb-longitude').fill('-46,655981');
    await page.locator('#erb-longitude').press('Tab');

    // Ao editar o endereço manualmente, o aviso do CEP é limpo; permanece o das coordenadas.
    await expect(page.locator('.erb-lookup--error')).toHaveCount(1);
    await expect(page.locator('.erb-lookup--error')).toContainText(
      'Não foi possível consultar o serviço de endereço agora.'
    );
    await choose(page, 'erb-tipoEstrutura', 'Rooftop');

    await page.locator(FORM).getByRole('button', { name: 'Cadastrar ERB' }).click();
    await expect(page.locator(FORM)).toHaveCount(0);
    const firstRow = page.locator('.erb-table tbody tr').first();
    await expect(firstRow).toContainText('SPO-0400');
    await expect(firstRow).toContainText('END-0400');
    await expect(firstRow).toContainText('Avenida Paulista');
  });
});
