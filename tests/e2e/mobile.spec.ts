import { expect, test } from '@playwright/test';
import { mockGeocoding } from './geocoding-mocks';

test.describe('Layout responsivo (mobile)', () => {
  test.beforeEach(async ({ page }) => {
    await mockGeocoding(page);
    await page.goto('/');
    await page.evaluate(() => window.localStorage.clear());
    await page.reload();
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
  });

  test('não gera rolagem horizontal na página e mostra dica da tabela', async ({ page }) => {
    const metrics = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      tableScrollWidth: document.querySelector<HTMLElement>('.cds--data-table-content')?.scrollWidth ?? 0,
      tableClientWidth: document.querySelector<HTMLElement>('.cds--data-table-content')?.clientWidth ?? 0,
    }));
    expect(metrics.scrollWidth).toBe(metrics.innerWidth);
    expect(metrics.tableScrollWidth).toBeGreaterThan(metrics.tableClientWidth);

    await expect(page.locator('.erb-table-hint')).toBeVisible();
    await expect(page.locator('.erb-stat__value')).toHaveText(['22', '14', '3', '2']);
    await expect(page.locator('.erb-page__title')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nova ERB' })).toBeVisible();

    // A tabela pode ser rolada horizontalmente até a coluna de ações.
    await page.evaluate(() => {
      const content = document.querySelector<HTMLElement>('.cds--data-table-content');
      if (content) {
        content.scrollIntoView({ block: 'center' });
        content.scrollLeft = content.scrollWidth;
      }
    });
    await expect(page.locator('.erb-table-hint')).not.toBeInViewport();
    const contentBox = await page.locator('.cds--data-table-content').boundingBox();
    const deleteButton = page.locator('.erb-row-action--danger').first();
    await expect(deleteButton).toBeInViewport();
    const deleteBox = await deleteButton.boundingBox();
    expect(contentBox).not.toBeNull();
    expect(deleteBox).not.toBeNull();
    expect((deleteBox?.x ?? 0) + (deleteBox?.width ?? 0)).toBeLessThanOrEqual((contentBox?.x ?? 0) + (contentBox?.width ?? 0) + 1);
  });

  test('modal de cadastro ocupa a tela e pode ser fechado', async ({ page }) => {
    const viewport = page.viewportSize();
    await page.getByRole('button', { name: 'Nova ERB' }).click();
    await expect(page.locator('#erb-form-modal')).toBeVisible();

    const box = await page.locator('#erb-form-modal .cds--modal-container').boundingBox();
    expect(box).not.toBeNull();
    expect(Math.round(box?.x ?? -1)).toBe(0);
    expect(Math.round(box?.width ?? 0)).toBe(viewport?.width);
    expect(Math.round(box?.height ?? 0)).toBe(viewport?.height);

    const overflow = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(overflow.scrollWidth).toBe(overflow.innerWidth);

    // Validação e rolagem interna do formulário funcionam em tela pequena.
    await page.locator('#erb-form-modal').getByRole('button', { name: 'Cadastrar ERB' }).click();
    await expect(page.locator('.erb-form .cds--inline-notification')).toBeVisible();
    await page.locator('#erb-observacoes').scrollIntoViewIfNeeded();
    await expect(page.locator('#erb-observacoes')).toBeVisible();

    await page.locator('#erb-form-modal').getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator('#erb-form-modal')).toHaveCount(0);
    await expect(page.locator('.erb-stat__value').first()).toHaveText('22');
  });

  test('abre configurações pelo cabeçalho, adiciona tecnologia e volta às estações', async ({ page }) => {
    await page.locator('.erb-header').getByRole('button', { name: 'Configurações' }).click();
    await expect(page.locator('.erb-page__title')).toHaveText('Configurações');
    await expect(page.locator('.erb-config-card')).toHaveCount(3);
    await expect(page).toHaveURL(/#configuracoes$/);

    const noOverflow = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(noOverflow.scrollWidth).toBe(noOverflow.innerWidth);

    const techCard = page.locator('.erb-config-card', {
      has: page.getByRole('heading', { name: 'Tecnologias', exact: true }),
    });
    await page.locator('#config-input-tecnologia').fill('5G RedCap');
    await techCard.getByRole('button', { name: 'Adicionar', exact: true }).click();
    await expect(page.locator('.erb-toast', { hasText: 'Tecnologia adicionada' })).toBeVisible();
    await expect(techCard).toContainText('6 opções');
    await expect(techCard).toContainText('5G RedCap');

    // Remover a opção recém-adicionada (sem uso) também funciona no celular.
    await techCard.getByRole('button', { name: 'Remover 5G RedCap' }).click();
    await expect(page.locator('.erb-toast', { hasText: 'Tecnologia removida' })).toBeVisible();
    await expect(techCard).toContainText('5 opções');

    await page.getByRole('button', { name: 'Voltar para estações' }).click();
    await expect(page.locator('.erb-page__title')).toHaveText('Estações Rádio Base');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
    await expect(page).toHaveURL(/#estacoes$/);
  });

  test('abre a página de importação pelo cabeçalho sem rolagem horizontal', async ({ page }) => {
    await page.locator('.erb-header').getByRole('button', { name: 'Importar dados' }).click();
    await expect(page.locator('.erb-page__title')).toHaveText('Importar dados em massa');
    await expect(page).toHaveURL(/#importar$/);
    await expect(page.locator('.erb-import-grid')).toBeVisible();
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Aguardando arquivo');
    await expect(page.locator('.erb-import-uploader')).toBeVisible();
    await expect(page.locator('.erb-import-help')).toBeVisible();

    const overflow = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(overflow.scrollWidth).toBe(overflow.innerWidth);

    await page.getByRole('button', { name: 'Voltar para estações' }).click();
    await expect(page.locator('.erb-page__title')).toHaveText('Estações Rádio Base');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
  });

  test('página de detalhes e exclusão funcionam em tela pequena', async ({ page }) => {
    await page.locator('.erb-name-link').first().click();
    const details = page.locator('#erb-details-page');
    await expect(details).toBeVisible();
    await expect(page.locator('.erb-details__title')).toHaveText('UDI-0022');
    await expect(details).toContainText('End ID END-0022');
    await expect(page.locator('.erb-details-card')).toHaveCount(7);
    await expect(page.locator('#erb-details-page .erb-details-map iframe')).toHaveAttribute(
      'src',
      /openstreetmap\.org\/export\/embed\.html/
    );

    const overflow = await page.evaluate(() => ({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(overflow.scrollWidth).toBe(overflow.innerWidth);
    await expect(details.getByRole('button', { name: 'Editar ERB' })).toBeVisible();
    await expect(details.getByRole('button', { name: 'Excluir ERB' })).toBeVisible();

    // Excluir diretamente da página de detalhes volta para a listagem.
    await details.getByRole('button', { name: 'Excluir ERB' }).click();
    await expect(page.locator('#erb-delete-modal')).toBeVisible();
    await expect(page.locator('#erb-delete-modal')).toContainText('UDI-0022');
    await page.locator('#erb-delete-modal .cds--btn--danger').click();
    await expect(page.locator('#erb-delete-modal')).toHaveCount(0);
    await expect(page.locator('#erb-details-page')).toHaveCount(0);
    await expect(page).toHaveURL(/#estacoes$/);
    await expect(page.locator('.erb-stat__value').first()).toHaveText('21');
  });
});
