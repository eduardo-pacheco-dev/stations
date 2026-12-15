import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { mockGeocoding } from './geocoding-mocks';

const FORM = '#erb-form-modal';
const DETAILS = '#erb-details-page';

async function openCleanApp(page: Page) {
  await mockGeocoding(page);
  await page.goto('/');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
}

async function goToConfig(page: Page) {
  await page.locator('.erb-header').getByRole('link', { name: 'Configurações', exact: true }).click();
  await expect(page.locator('.erb-page__title')).toHaveText('Configurações');
  await expect(page.locator('.erb-config-card')).toHaveCount(3);
  await expect(page).toHaveURL(/#configuracoes$/);
}

function configCard(page: Page, title: string): Locator {
  return page.locator('.erb-config-card', {
    has: page.getByRole('heading', { name: title, exact: true }),
  });
}

async function addOption(page: Page, tipo: string, value: string) {
  await page.locator(`#config-input-${tipo}`).fill(value);
  await configCard(page, tipo === 'operadora' ? 'Operadoras' : tipo === 'tecnologia' ? 'Tecnologias' : 'Status')
    .getByRole('button', { name: 'Adicionar', exact: true })
    .click();
}

async function choose(page: Page, id: string, option: string) {
  await page.locator(`#${id}`).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.describe('Página de configurações', () => {
  test.beforeEach(async ({ page }) => {
    await openCleanApp(page);
    await goToConfig(page);
  });

  test('exibe as listas padrão com contagem de uso e navega entre páginas', async ({ page }) => {
    const operators = configCard(page, 'Operadoras');
    const technologies = configCard(page, 'Tecnologias');
    const statuses = configCard(page, 'Status');

    await expect(operators).toContainText('6 opções');
    await expect(technologies).toContainText('5 opções');
    await expect(statuses).toContainText('4 opções');

    for (const option of ['Vivo', 'Claro', 'TIM', 'Oi', 'Algar Telecom', 'Outra']) {
      await expect(operators.locator('.erb-config-item__value', { hasText: new RegExp(`^${option}$`) })).toBeVisible();
    }
    for (const option of ['5G NR', '4G LTE', '3G UMTS', '2G GSM', 'NB-IoT']) {
      await expect(technologies.locator('.erb-config-item__value', { hasText: new RegExp(`^${option}$`) })).toBeVisible();
    }
    for (const option of ['Ativa', 'Em manutenção', 'Inativa', 'Planejada']) {
      await expect(statuses.locator('.erb-config-item__value', { hasText: new RegExp(`^${option}$`) })).toBeVisible();
    }

    // Contagem de uso calculada a partir das ERBs cadastradas.
    await expect(operators.locator('.erb-config-item', { hasText: 'Vivo' })).toContainText('6 ERBs');
    await expect(statuses.locator('.erb-config-item', { hasText: /^Ativa/ })).toContainText('14 ERBs');
    await expect(operators.locator('.erb-config-item', { hasText: /^Outra/ })).not.toContainText('ERB');

    // Navegação de volta ao painel de estações.
    await page.getByRole('button', { name: 'Voltar para estações' }).click();
    await expect(page.locator('.erb-page__title')).toHaveText('Estações Rádio Base');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
    await expect(page).toHaveURL(/#estacoes$/);

    // O ícone de engrenagem do cabeçalho também abre as configurações.
    await page.locator('.erb-header').getByRole('button', { name: 'Configurações' }).click();
    await expect(page.locator('.erb-page__title')).toHaveText('Configurações');
    await expect(page).toHaveURL(/#configuracoes$/);

    // A página pode ser recarregada diretamente no hash de configurações.
    await page.reload();
    await expect(page.locator('.erb-page__title')).toHaveText('Configurações');
    await expect(page.locator('.erb-config-card')).toHaveCount(3);
  });

  test('adiciona operadora, tecnologia e status e usa os novos valores nas ERBs', async ({ page }) => {
    const operators = configCard(page, 'Operadoras');
    const technologies = configCard(page, 'Tecnologias');
    const statuses = configCard(page, 'Status');

    await addOption(page, 'operadora', '  Nextel   Brasil ');
    await expect(page.locator('.erb-toast', { hasText: 'Operadora adicionada' })).toContainText('Nextel Brasil');
    await expect(operators).toContainText('7 opções');
    await expect(operators.locator('.erb-config-item__value', { hasText: /^Nextel Brasil$/ })).toBeVisible();

    await addOption(page, 'tecnologia', '5G RedCap');
    await expect(page.locator('.erb-toast', { hasText: 'Tecnologia adicionada' })).toBeVisible();
    await expect(technologies).toContainText('6 opções');

    await addOption(page, 'status', 'Em homologação');
    await expect(page.locator('.erb-toast', { hasText: 'Status adicionado' })).toBeVisible();
    await expect(statuses).toContainText('5 opções');

    // Volta para estações e cadastra uma ERB usando as três novas opções.
    await page.getByRole('button', { name: 'Voltar para estações' }).click();
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
    await page.getByRole('button', { name: 'Nova ERB' }).click();
    await expect(page.locator(FORM)).toBeVisible();

    await page.locator('#erb-siteId').fill('SPO-0300');
    await page.locator('#erb-endId').fill('END-0300');
    await choose(page, 'erb-operadora', 'Nextel Brasil');
    await choose(page, 'erb-tecnologia', '5G RedCap');
    await choose(page, 'erb-status', 'Em homologação');
    await page.locator('#erb-logradouro').fill('Rua das Inovações');
    await page.locator('#erb-numero').fill('100');
    await page.locator('#erb-cidade').fill('São Paulo');
    await choose(page, 'erb-uf', 'SP');
    await page.locator('#erb-latitude').fill('-23,55');
    await page.locator('#erb-longitude').fill('-46,63');
    await choose(page, 'erb-tipoEstrutura', 'Rooftop');

    await page.locator(FORM).getByRole('button', { name: 'Cadastrar ERB' }).click();
    await expect(page.locator(FORM)).toHaveCount(0);
    await expect(page.locator('.erb-stat__value')).toHaveText(['23', '14', '3', '2']);

    const firstRow = page.locator('.erb-table tbody tr').first();
    await expect(firstRow).toContainText('SPO-0300');
    await expect(firstRow).toContainText('END-0300');
    await expect(firstRow).toContainText('Nextel Brasil');
    await expect(firstRow).toContainText('5G RedCap');
    await expect(firstRow).toContainText('Em homologação');

    // Filtros da listagem também recebem as novas opções.
    await choose(page, 'filtro-operadora', 'Nextel Brasil');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(1);
    await choose(page, 'filtro-status', 'Em homologação');
    await expect(page.locator('.erb-toolbar__count')).toHaveText('1 de 23 estações');

    // Página de detalhes exibe o status personalizado.
    await firstRow.locator('.erb-name-link').click();
    await expect(page.locator(DETAILS)).toContainText('Nextel Brasil');
    await expect(page.locator(DETAILS)).toContainText('5G RedCap');
    await expect(page.locator(DETAILS)).toContainText('Em homologação');
    await page.locator(DETAILS).getByRole('button', { name: 'Voltar para estações' }).click();

    // De volta às configurações, a contagem de uso reflete a nova ERB e a
    // remoção é bloqueada com aviso.
    await page.locator('.erb-header').getByRole('button', { name: 'Configurações' }).click();
    await expect(page.locator('.erb-config-card')).toHaveCount(3);
    const nextelItem = operators.locator('.erb-config-item', { hasText: 'Nextel Brasil' });
    await expect(nextelItem).toContainText('1 ERB');
    await nextelItem.getByRole('button', { name: 'Remover Nextel Brasil' }).click();
    const warning = page.locator('.erb-toast', { hasText: 'Opção em uso' });
    await expect(warning).toContainText('1 ERB utiliza');
    await expect(nextelItem).toBeVisible();
  });

  test('valida duplicatas/valores inválidos, remove opção sem uso e bloqueia opção em uso', async ({ page }) => {
    const operators = configCard(page, 'Operadoras');

    // Duplicata sem diferenciar caixa.
    await addOption(page, 'operadora', 'vivo');
    await expect(page.locator('#config-input-operadora')).toHaveAttribute('aria-invalid', 'true');
    await expect(operators).toContainText('Já existe uma opção com esse nome.');
    await expect(operators).toContainText('6 opções');

    // O erro some ao digitar novamente.
    await page.locator('#config-input-operadora').fill('Nextel');
    await expect(page.locator('#config-input-operadora')).not.toHaveAttribute('aria-invalid', 'true');

    // Valor vazio.
    await addOption(page, 'operadora', '   ');
    await expect(operators).toContainText('Informe um nome para a opção.');

    // Vírgula não é permitida (quebraria a lista de validação da planilha).
    await addOption(page, 'operadora', 'Nextel, SA');
    await expect(operators).toContainText('Não utilize vírgulas.');
    await expect(operators).toContainText('6 opções');

    // Remover opção sem uso ("Outra" não é usada pelas ERBs de exemplo).
    const otherItem = operators.locator('.erb-config-item', { hasText: /^Outra/ });
    await otherItem.getByRole('button', { name: 'Remover Outra' }).click();
    await expect(page.locator('.erb-toast', { hasText: 'Operadora removida' })).toContainText('Outra');
    await expect(operators).toContainText('5 opções');
    await expect(operators.locator('.erb-config-item__value', { hasText: /^Outra$/ })).toHaveCount(0);

    // Remover opção em uso é bloqueado com aviso.
    const vivoItem = operators.locator('.erb-config-item', { hasText: /^Vivo/ });
    await vivoItem.getByRole('button', { name: 'Remover Vivo' }).click();
    const warning = page.locator('.erb-toast', { hasText: 'Opção em uso' });
    await expect(warning).toContainText('6 ERBs utilizam');
    await expect(operators).toContainText('5 opções');
    await expect(operators.locator('.erb-config-item__value', { hasText: /^Vivo$/ })).toBeVisible();

    // A lista atualizada aparece no formulário e no filtro de operadoras.
    await page.getByRole('button', { name: 'Voltar para estações' }).click();
    await page.getByRole('button', { name: 'Nova ERB' }).click();
    await page.locator('#erb-operadora').click();
    await expect(page.getByRole('option', { name: 'Outra', exact: true })).toHaveCount(0);
    await expect(page.getByRole('option', { name: 'Vivo', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator(FORM).getByRole('button', { name: 'Cancelar' }).click();

    await page.locator('#filtro-operadora').click();
    await expect(page.getByRole('option', { name: 'Outra', exact: true })).toHaveCount(0);
    await expect(page.getByRole('option', { name: 'Vivo', exact: true })).toBeVisible();
  });
});
