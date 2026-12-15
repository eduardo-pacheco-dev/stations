import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const FORM = '#erb-form-modal';
const DETAILS = '#erb-details-modal';
const DELETE = '#erb-delete-modal';

async function openCleanApp(page: Page) {
  await page.goto('/');
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
}

async function choose(page: Page, id: string, option: string) {
  await page.locator(`#${id}`).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function fillRequiredFields(
  page: Page,
  overrides: Partial<Record<'nome' | 'logradouro' | 'numero' | 'cidade' | 'latitude' | 'longitude', string>> = {}
) {
  await page.locator('#erb-nome').fill(overrides.nome ?? 'ERB Nova Faria Lima');
  await choose(page, 'erb-operadora', 'Vivo');
  await choose(page, 'erb-tecnologia', '5G NR');
  await choose(page, 'erb-status', 'Planejada');
  await page.locator('#erb-logradouro').fill(overrides.logradouro ?? 'Avenida Brigadeiro Faria Lima');
  await page.locator('#erb-numero').fill(overrides.numero ?? '3477');
  await page.locator('#erb-cep').fill('04538133');
  await page.locator('#erb-cidade').fill(overrides.cidade ?? 'São Paulo');
  await choose(page, 'erb-uf', 'SP');
  await page.locator('#erb-dataAtivacao').fill('2027-04-15');
  await page.locator('#erb-latitude').fill(overrides.latitude ?? '-23,587600');
  await page.locator('#erb-longitude').fill(overrides.longitude ?? '-46,682300');
  await choose(page, 'erb-tipoEstrutura', 'Rooftop');
  await page.locator('#erb-altura').fill('38.5');
  await page.locator('#erb-bandas').fill('700 MHz, 3,5 GHz');
  await page.locator('#erb-observacoes').fill('Estação planejada para o corredor da Faria Lima.');
}

test.describe('Listagem e filtros', () => {
  test.beforeEach(async ({ page }) => {
    await openCleanApp(page);
  });

  test('carrega resumo, primeira página e paginação', async ({ page }) => {
    await expect(page).toHaveTitle('Gestão de ERBs');
    await expect(page.locator('.erb-page__title')).toHaveText('Estações Rádio Base');
    await expect(page.locator('.erb-stat__value')).toHaveText(['22', '14', '3', '2']);
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
    await expect(page.locator('.erb-table tbody tr').first()).toContainText('ERB Triângulo');
    await expect(page.locator('.erb-toolbar__count')).toHaveText('22 estações cadastradas');
    await expect(page.locator('.erb-pagination')).toContainText('1–10 de 22 itens');

    // Paginação
    await page.locator('.erb-pagination .cds--pagination__button--forward').click();
    await expect(page.locator('.erb-pagination')).toContainText('11–20 de 22 itens');
    await expect(page.locator('.erb-table tbody tr').first()).toContainText('ERB Centro Histórico');
    await page.locator('.erb-pagination .cds--pagination__button--forward').click();
    await expect(page.locator('.erb-pagination')).toContainText('21–22 de 22 itens');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(2);
    await page.locator('.erb-pagination .cds--pagination__button--backward').click();
    await expect(page.locator('.erb-pagination')).toContainText('11–20 de 22 itens');
  });

  test('busca sem acentos, filtra por status/operadora/UF e limpa filtros', async ({ page }) => {
    const search = page.locator('#filtro-busca');

    await search.fill('campinas');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(1);
    await expect(page.locator('.erb-table tbody tr').first()).toContainText('ERB Campinas Shopping');
    await expect(page.locator('.erb-toolbar__count')).toHaveText('1 de 22 estações');

    await page.getByRole('button', { name: 'Limpar filtros' }).first().click();
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
    await expect(search).toHaveValue('');

    await search.fill('sao paulo');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(3);

    await page.getByRole('button', { name: 'Limpar filtros' }).first().click();
    await choose(page, 'filtro-status', 'Planejada');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(3);
    await expect(page.locator('.erb-toolbar__count')).toHaveText('3 de 22 estações');
    for (const row of await page.locator('.erb-table tbody tr').all()) {
      await expect(row).toContainText('Planejada');
    }

    await choose(page, 'filtro-operadora', 'Claro');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(1);
    await expect(page.locator('.erb-table tbody tr').first()).toContainText('ERB CIC');

    await choose(page, 'filtro-uf', 'PR');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(1);

    await page.getByRole('button', { name: 'Limpar filtros' }).first().click();
    await choose(page, 'filtro-operadora', 'Vivo');
    await choose(page, 'filtro-status', 'Ativa');
    await expect(page.locator('.erb-toolbar__count')).toHaveText('5 de 22 estações');

    // Estado vazio por filtro
    await search.fill('estação que não existe');
    await expect(page.locator('.erb-empty__title')).toHaveText('Nenhuma ERB encontrada');
    await page.locator('.erb-empty').getByRole('button', { name: 'Limpar filtros' }).click();
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
    await expect(page.locator('.erb-toolbar__count')).toHaveText('22 estações cadastradas');
  });

  test('ordena por nome e por data de atualização', async ({ page }) => {
    const firstRow = page.locator('.erb-table tbody tr').first();
    await expect(firstRow).toContainText('ERB Triângulo');

    // Clicar em "Atualizado em" (já ativo em DESC) alterna para ASC.
    await page.locator('.erb-table th', { hasText: 'Atualizado em' }).getByRole('button').click();
    await expect(firstRow).toContainText('ERB Meireles');

    await page.locator('.erb-table th', { hasText: 'Atualizado em' }).getByRole('button').click();
    await expect(firstRow).toContainText('ERB Triângulo');

    await page.locator('.erb-table th', { hasText: 'Nome' }).getByRole('button').click();
    await expect(firstRow).toContainText('ERB Água Verde');
    await page.locator('.erb-table th', { hasText: 'Nome' }).getByRole('button').click();
    await expect(firstRow).toContainText('ERB Triângulo');

    await page.locator('.erb-table th', { hasText: 'Código' }).getByRole('button').click();
    await expect(firstRow).toContainText('ERB-0001');
  });

  test('atualiza os dados pelo botão Atualizar', async ({ page }) => {
    await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
    await expect(page.locator('.erb-stat__value').first()).toHaveText('22');
  });
});

test.describe('CRUD de ERBs', () => {
  test.beforeEach(async ({ page }) => {
    await openCleanApp(page);
  });

  test('valida campos obrigatórios antes de salvar', async ({ page }) => {
    await page.getByRole('button', { name: 'Nova ERB' }).click();
    await expect(page.locator(FORM)).toBeVisible();
    await page.locator(FORM).getByRole('button', { name: 'Cadastrar ERB' }).click();

    await expect(page.locator('.erb-form .cds--inline-notification')).toContainText(
      'Verifique os campos destacados'
    );
    await expect(page.locator('.erb-form .cds--form-requirement')).toHaveCount(10);
    await expect(page.locator('#erb-nome')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#erb-nome')).toBeFocused();

    // Preencher o primeiro campo remove o erro dele.
    await page.locator('#erb-nome').fill('ERB Teste');
    await expect(page.locator('#erb-nome')).not.toHaveAttribute('aria-invalid', 'true');

    // Cancelar não cria registro.
    await page.locator(FORM).getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator(FORM)).toHaveCount(0);
    await expect(page.locator('.erb-stat__value').first()).toHaveText('22');
  });

  test('cadastra uma ERB, persiste após recarregar e exibe os detalhes', async ({ page }) => {
    await page.getByRole('button', { name: 'Nova ERB' }).click();
    await expect(page.locator(FORM)).toBeVisible();

    await fillRequiredFields(page);
    // Máscara de CEP aplicada durante a digitação.
    await expect(page.locator('#erb-cep')).toHaveValue('04538-133');
    // O botão de submit oculto não pode aparecer para o usuário.
    await expect(page.locator(FORM).getByRole('button', { name: 'Salvar', exact: true })).toBeHidden();

    await page.locator(FORM).getByRole('button', { name: 'Cadastrar ERB' }).click();
    await expect(page.locator(FORM)).toHaveCount(0);

    const toast = page.locator('.erb-toast', { hasText: 'ERB cadastrada' });
    await expect(toast).toContainText('ERB-0023');
    await expect(toast).toContainText('ERB Nova Faria Lima');
    await expect(page.locator('.erb-stat__value')).toHaveText(['23', '14', '3', '2']);

    const firstRow = page.locator('.erb-table tbody tr').first();
    await expect(firstRow).toContainText('ERB-0023');
    await expect(firstRow).toContainText('ERB Nova Faria Lima');
    await expect(firstRow).toContainText('Vivo');
    await expect(firstRow).toContainText('5G NR');
    await expect(firstRow).toContainText('São Paulo/SP');
    await expect(firstRow).toContainText('Planejada');

    // Persistência no armazenamento do backend de demonstração.
    await page.reload();
    await expect(page.locator('.erb-stat__value').first()).toHaveText('23');
    await expect(page.locator('.erb-table tbody tr').first()).toContainText('ERB-0023');

    // Detalhes
    await page.locator('.erb-name-link', { hasText: 'ERB Nova Faria Lima' }).click();
    await expect(page.locator(DETAILS)).toBeVisible();
    await expect(page.locator('.erb-details__title')).toHaveText('ERB Nova Faria Lima');
    await expect(page.locator(DETAILS)).toContainText('Avenida Brigadeiro Faria Lima, 3477 — São Paulo/SP');
    await expect(page.locator(DETAILS)).toContainText('04538-133');
    await expect(page.locator(DETAILS)).toContainText('-23,587600°');
    await expect(page.locator(DETAILS)).toContainText('Rooftop · 38,5 m');
    await expect(page.locator(DETAILS)).toContainText('15/04/2027');
    await expect(page.locator(DETAILS)).toContainText('700 MHz, 3,5 GHz');
    await expect(page.locator(DETAILS)).toContainText('Estação planejada para o corredor da Faria Lima.');

    await page.locator(DETAILS).getByRole('button', { name: 'Fechar detalhes' }).click();
    await expect(page.locator(DETAILS)).toHaveCount(0);
  });

  test('edita uma ERB pelos detalhes e atualiza lista e resumo', async ({ page }) => {
    const row = page.locator('.erb-table tbody tr', { hasText: 'ERB-0003' });
    await row.locator('.erb-name-link').click();
    await expect(page.locator(DETAILS)).toBeVisible();
    await page.locator(DETAILS).getByRole('button', { name: 'Editar ERB' }).click();

    await expect(page.locator(FORM)).toBeVisible();
    await expect(page.locator(FORM)).toContainText('Editar ERB-0003');
    await expect(page.locator('#erb-nome')).toHaveValue('ERB Campinas Shopping');
    await expect(page.locator('#erb-cep')).toHaveValue('13013-161');

    await page.locator('#erb-nome').fill('ERB Campinas Centro');
    await choose(page, 'erb-status', 'Ativa');
    await page.locator('#erb-observacoes').fill('Manutenção concluída.');
    await page.locator(FORM).getByRole('button', { name: 'Salvar alterações' }).click();

    await expect(page.locator(FORM)).toHaveCount(0);
    await expect(page.locator('.erb-toast', { hasText: 'ERB atualizada' })).toContainText('ERB-0003');
    await expect(page.locator('.erb-stat__value')).toHaveText(['22', '15', '2', '2']);

    const updatedRow = page.locator('.erb-table tbody tr', { hasText: 'ERB-0003' });
    await expect(updatedRow).toContainText('ERB Campinas Centro');
    await expect(updatedRow).toContainText('Ativa');
    await expect(updatedRow).not.toContainText('Em manutenção');

    await updatedRow.locator('.erb-row-action').first().click();
    await expect(page.locator(DETAILS)).toContainText('ERB Campinas Centro');
    await expect(page.locator(DETAILS)).toContainText('Manutenção concluída.');
    await page.locator(DETAILS).getByRole('button', { name: 'Fechar detalhes' }).click();

    await page.reload();
    await expect(page.locator('.erb-table tbody tr', { hasText: 'ERB-0003' })).toContainText(
      'ERB Campinas Centro'
    );
  });

  test('exclui uma ERB somente após confirmação', async ({ page }) => {
    const row = page.locator('.erb-table tbody tr', { hasText: 'ERB-0003' });
    await row.locator('.erb-row-action--danger').click();
    await expect(page.locator(DELETE)).toBeVisible();
    await expect(page.locator(DELETE)).toContainText('ERB-0003');
    await expect(page.locator(DELETE)).toContainText('ERB Campinas Shopping');

    // Cancelar preserva o registro.
    await page.locator(DELETE).getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator(DELETE)).toHaveCount(0);
    await expect(page.locator('.erb-table tbody tr', { hasText: 'ERB-0003' })).toHaveCount(1);

    await row.locator('.erb-row-action--danger').click();
    await page.locator(`${DELETE} .cds--btn--danger`).click();
    await expect(page.locator(DELETE)).toHaveCount(0);
    await expect(page.locator('.erb-toast', { hasText: 'ERB excluída' })).toContainText('ERB-0003');
    await expect(page.locator('.erb-stat__value')).toHaveText(['21', '14', '2', '2']);
    await expect(page.locator('.erb-table tbody tr', { hasText: 'ERB-0003' })).toHaveCount(0);

    await page.reload();
    await expect(page.locator('.erb-stat__value').first()).toHaveText('21');
    await expect(page.locator('.erb-table tbody tr', { hasText: 'ERB-0003' })).toHaveCount(0);
  });

  test('campos opcionais vazios e coordenadas inválidas', async ({ page }) => {
    await page.getByRole('button', { name: 'Nova ERB' }).click();
    await fillRequiredFields(page, { latitude: '95', longitude: '-200' });
    await page.locator('#erb-altura').fill('350');
    await page.locator('#erb-dataAtivacao').fill('');
    await page.locator(FORM).getByRole('button', { name: 'Cadastrar ERB' }).click();

    await expect(page.locator('#erb-latitude')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#erb-longitude')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#erb-altura')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('.erb-form .cds--form-requirement')).toHaveCount(3);

    await page.locator('#erb-latitude').fill('-22,900914');
    await page.locator('#erb-longitude').fill('-47,060526');
    await page.locator('#erb-altura').fill('');
    await page.locator('#erb-bandas').fill('');
    await page.locator('#erb-observacoes').fill('');
    await page.locator('#erb-numero').fill('');
    await page.locator('#erb-cep').fill('');

    await page.locator(FORM).getByRole('button', { name: 'Cadastrar ERB' }).click();
    await expect(page.locator(FORM)).toHaveCount(0);
    await expect(page.locator('.erb-table tbody tr').first()).toContainText('ERB-0023');

    await page.locator('.erb-table tbody tr').first().locator('.erb-name-link').click();
    await expect(page.locator(DETAILS)).toContainText('Data de ativação');
    await expect(page.locator(DETAILS)).toContainText('Não informada');
    await expect(page.locator(DETAILS)).toContainText('Nenhuma observação registrada.');
    await expect(page.locator(DETAILS)).toContainText('Estrutura');
    await expect(page.locator(DETAILS)).toContainText('Rooftop · Não informada');
  });
});
