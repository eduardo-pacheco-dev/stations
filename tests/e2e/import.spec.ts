import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { IMPORT_COLUMNS } from '../../src/lib/import';
import type { ErbFormValues } from '../../src/types';

const HEADER = IMPORT_COLUMNS.map((column) => column.label).join(';');
const FIELDS = IMPORT_COLUMNS.map((column) => column.field);

function pad3(value: number): string {
  return String(value).padStart(3, '0');
}

function csvCell(value: string): string {
  return /[;"\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function csvRow(values: Partial<Record<keyof ErbFormValues, string>>): string {
  return FIELDS.map((field) => csvCell(values[field] ?? '')).join(';');
}

function validData(index: number): Partial<Record<keyof ErbFormValues, string>> {
  return {
    siteId: `IMP-${pad3(index)}`,
    endId: `END-${pad3(index)}`,
    operadora: index % 2 === 0 ? 'Claro' : 'Vivo',
    tecnologia: '4G LTE',
    status: 'Ativa',
    logradouro: 'Rua de Teste',
    numero: String(index),
    cidade: 'Campinas',
    uf: 'SP',
    cep: '13010-000',
    latitude: '-22,9',
    longitude: '-47,06',
    tipoEstrutura: 'Torre',
    altura: '30',
    bandas: '',
    dataAtivacao: '',
    observacoes: '',
  };
}

function csvText(lines: string[]): string {
  return `\uFEFF${[HEADER, ...lines].join('\r\n')}\r\n`;
}

async function openImportPage(page: Page) {
  await page.goto('/#importar');
  await expect(page.locator('.erb-import-grid')).toBeVisible();
  await expect(page.locator('.erb-import-status__tag')).toHaveText('Aguardando arquivo');
}

async function uploadCsv(page: Page, name: string, csv: string) {
  await page.locator('.erb-import-uploader input[type="file"]').setInputFiles({
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf8'),
  });
}

test.describe('Importação em massa', () => {
  test('abre pela navegação, baixa os modelos e volta para estações', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);

    await page.locator('.erb-header').getByRole('link', { name: 'Importar', exact: true }).click();
    await expect(page).toHaveURL(/#importar$/);
    await expect(page.locator('.erb-page__title')).toHaveText('Importar dados em massa');
    await expect(page.locator('.erb-import-grid')).toBeVisible();
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Aguardando arquivo');
    await expect(page.locator('.erb-import-steps')).toContainText('lotes de 25');

    // Recarregar mantém a página de importação.
    await page.reload();
    await expect(page.locator('.erb-page__title')).toHaveText('Importar dados em massa');
    await expect(page.locator('.erb-import-grid')).toBeVisible();

    // Modelo XLSX: abas ERBs (somente cabeçalho) e Instruções.
    const [xlsxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Baixar modelo (.xlsx)' }).click(),
    ]);
    expect(xlsxDownload.suggestedFilename()).toBe('modelo-importacao-erbs.xlsx');
    const xlsxPath = await xlsxDownload.path();
    const workbook = XLSX.read(readFileSync(xlsxPath), { type: 'buffer' });
    expect(workbook.SheetNames).toEqual(['ERBs', 'Instruções']);
    const templateRows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.ERBs, {
      header: 1,
      defval: '',
      raw: true,
    });
    expect(templateRows).toEqual([IMPORT_COLUMNS.map((column) => column.label)]);
    const instructionRows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets['Instruções'], {
      header: 1,
      defval: '',
      raw: true,
    });
    expect(String(instructionRows[0][0])).toContain('Modelo de importação');
    expect(instructionRows.some((row) => row[0] === 'Site ID' && row[1] === 'Sim')).toBe(true);

    // Modelo CSV.
    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Baixar modelo (.csv)' }).click(),
    ]);
    expect(csvDownload.suggestedFilename()).toBe('modelo-importacao-erbs.csv');
    const csvContent = readFileSync(await csvDownload.path(), 'utf8');
    expect(csvContent.replace(/^\uFEFF/, '').trim()).toBe(HEADER);

    // Voltando às estações, os dados carregados continuam disponíveis.
    await page.getByRole('button', { name: 'Voltar para estações' }).click();
    await expect(page.locator('.erb-page__title')).toHaveText('Estações Rádio Base');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(10);
    await expect(page).toHaveURL(/#estacoes$/);

    // O ícone de upload do cabeçalho também abre a importação.
    await page.locator('.erb-header').getByRole('button', { name: 'Importar dados' }).click();
    await expect(page.locator('.erb-page__title')).toHaveText('Importar dados em massa');
    await expect(page).toHaveURL(/#importar$/);
  });

  test('importa lote misto com status em tempo real, relatório de erros e dados normalizados', async ({ page }) => {
    await openImportPage(page);

    const lines: string[] = [];
    // Linha 1 (válida): opções sem caixa/acentos, CEP sem zero, data dd/mm/aaaa,
    // coordenadas DMS, altura com unidade e campos com aspas/ponto e vírgula.
    const first: Partial<Record<keyof ErbFormValues, string>> = {
      siteId: 'IMP-0001',
      endId: 'END-0001',
      operadora: 'vivo',
      tecnologia: '5g nr',
      status: 'ATIVA',
      detentora: 'IHS Towers',
      idDetentora: 'IHS-0001',
      logradouro: 'Avenida Paulista',
      numero: '1578',
      cidade: 'São Paulo',
      uf: 'sp',
      cep: '1310100',
      latitude: "23°33'1,8\"S",
      longitude: '46°37\'59,88"W',
      tipoEstrutura: 'rooftop',
      altura: '42 m',
      bandas: '700 MHz, 2,1 GHz',
      dataAtivacao: '15/03/2024',
      observacoes: 'Linha importada; com "aspas" e ponto e vírgula.',
    };
    lines.push(csvRow(first));

    // Linhas 2–55 válidas.
    for (let index = 2; index <= 55; index += 1) {
      lines.push(csvRow(validData(index)));
    }

    // Linhas 56–60 inválidas (linhas 57–61 da planilha, pois o cabeçalho é a linha 1).
    lines.push(
      csvRow({
        siteId: '',
        endId: '',
        operadora: 'Inexistente',
        tecnologia: '5G NR',
        status: 'Ativa',
        logradouro: 'Rua X',
        cidade: 'São Paulo',
        uf: 'SP',
        latitude: '95',
        longitude: '-46,6',
        tipoEstrutura: 'Torre',
      })
    );
    lines.push(
      csvRow({
        ...validData(90),
        siteId: 'BAD-0002',
        endId: 'END-BAD2',
        latitude: "23°99'00\"",
      })
    );
    lines.push(
      csvRow({
        ...validData(90),
        siteId: 'BAD-0003',
        endId: 'END-BAD3',
        status: 'Status inexistente',
        uf: 'ZZ',
        cep: '123',
      })
    );
    lines.push(
      csvRow({
        ...validData(90),
        siteId: 'BAD-0004',
        endId: 'END-BAD4',
        dataAtivacao: '31/02/2024',
        altura: '400',
      })
    );
    lines.push(
      csvRow({
        ...validData(90),
        siteId: 'BAD-0005',
        endId: 'END-BAD5',
        logradouro: '',
        cidade: '',
        tipoEstrutura: 'Prédio',
        latitude: '',
        longitude: 'abc',
      })
    );

    await uploadCsv(page, 'lote-misto.csv', csvText(lines));

    // Arquivo lido: status "Pronto para importar" e pré-visualização.
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Pronto para importar');
    await expect(page.locator('.erb-import-summary')).toContainText('60 linhas de dados');
    await expect(page.locator('.erb-import-summary')).toContainText('19 de 19 colunas reconhecidas');
    await expect(page.locator('.erb-import-summary')).toContainText('Cabeçalho na linha 1');
    await expect(page.locator('.erb-import-preview-table tbody tr')).toHaveCount(5);
    await expect(page.locator('.erb-import-preview-table tbody tr').first()).toContainText('IMP-0001');
    await expect(page.locator('.erb-import-preview-table tbody tr').first()).toContainText('END-0001');
    await expect(page.locator('.erb-import-preview-table tbody tr').first()).toContainText('São Paulo/sp');
    await expect(page.locator('.erb-import-status')).toContainText('Arquivo lido: 60 linhas prontas');
    await expect(page.locator('.erb-import-status')).toContainText('Pendentes');
    await expect(
      page.locator('.erb-import-counter', { hasText: 'Total de linhas' }).locator('.erb-import-counter__value')
    ).toHaveText('60');

    // Inicia a importação: 55 linhas válidas em 3 lotes (25 + 25 + 5).
    await page.getByRole('button', { name: 'Importar 60 linhas' }).click();
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Importando');
    await expect(page.locator('.erb-import-status')).toContainText('Processando lote');

    // Status final e contadores.
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Concluído com erros', {
      timeout: 20000,
    });
    const counters = page.locator('.erb-import-counter');
    await expect(counters.filter({ hasText: 'Total de linhas' }).locator('.erb-import-counter__value')).toHaveText('60');
    await expect(counters.filter({ hasText: 'Importadas' }).locator('.erb-import-counter__value')).toHaveText('55');
    await expect(counters.filter({ hasText: 'Com erro' }).locator('.erb-import-counter__value')).toHaveText('5');
    await expect(counters.filter({ hasText: 'Pendentes' }).locator('.erb-import-counter__value')).toHaveText('0');
    await expect(page.locator('.erb-import-status__progress')).toContainText('60 de 60 linhas processadas (100%)');
    await expect(page.locator('.erb-import-status')).toContainText('55 ERBs importadas; 5 linhas não foram importadas');

    // Tabela de erros com número da linha, IDs e motivos.
    const errorRows = page.locator('.erb-import-errors-table tbody tr');
    await expect(errorRows).toHaveCount(5);
    await expect(errorRows.nth(0)).toContainText('57');
    await expect(errorRows.nth(0)).toContainText('Site ID é obrigatório.');
    await expect(errorRows.nth(0)).toContainText('End ID é obrigatório.');
    await expect(errorRows.nth(0)).toContainText('Selecione uma opção válida para operadora.');
    await expect(errorRows.nth(0)).toContainText('latitude válida');
    await expect(errorRows.nth(1)).toContainText('58');
    await expect(errorRows.nth(1)).toContainText('BAD-0002');
    await expect(errorRows.nth(1)).toContainText('latitude válida');
    await expect(errorRows.nth(2)).toContainText('59');
    await expect(errorRows.nth(2)).toContainText('Selecione uma opção válida para status.');
    await expect(errorRows.nth(2)).toContainText('Selecione uma opção válida para UF.');
    await expect(errorRows.nth(2)).toContainText('Informe um CEP válido com 8 dígitos.');
    await expect(errorRows.nth(3)).toContainText('60');
    await expect(errorRows.nth(3)).toContainText('Informe uma data de ativação válida.');
    await expect(errorRows.nth(3)).toContainText('A altura deve ser maior que 0 e no máximo 300 metros.');
    await expect(errorRows.nth(4)).toContainText('61');
    await expect(errorRows.nth(4)).toContainText('Logradouro é obrigatório.');
    await expect(errorRows.nth(4)).toContainText('Cidade é obrigatória.');
    await expect(errorRows.nth(4)).toContainText(/tipo de estrutura/i);

    // Relatório de erros em CSV.
    const [reportDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Baixar relatório (CSV)' }).click(),
    ]);
    expect(reportDownload.suggestedFilename()).toBe('relatorio-erros-importacao.csv');
    const report = readFileSync(await reportDownload.path(), 'utf8').replace(/^\uFEFF/, '');
    const reportLines = report.trim().split('\r\n');
    expect(reportLines[0]).toBe('Linha;Site ID;End ID;Erro');
    expect(reportLines).toHaveLength(6);
    expect(reportLines[1]).toContain('57;;;');
    expect(reportLines[2]).toContain('58;BAD-0002;END-BAD2;');

    // "Nova importação" limpa o status e o arquivo.
    await page.getByRole('button', { name: 'Nova importação' }).click();
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Aguardando arquivo');
    await expect(page.locator('.erb-import-errors')).toHaveCount(0);
    await expect(page.locator('.erb-import-preview-table')).toHaveCount(0);
    await expect(
      page.locator('.erb-import-counter', { hasText: 'Total de linhas' }).locator('.erb-import-counter__value')
    ).toHaveText('0');

    // De volta às estações: as 55 ERBs já estão no estado da listagem, sem recarregar.
    await page.getByRole('button', { name: 'Voltar para estações' }).click();
    await expect(page.locator('.erb-page__title')).toHaveText('Estações Rádio Base');
    await expect(page.locator('.erb-stat__value').first()).toHaveText('77');
    await expect(page.locator('.erb-toolbar__count')).toHaveText('77 estações cadastradas');

    // A primeira ERB importada está normalizada (opções canônicas, CEP, data e coordenadas).
    await page.locator('#filtro-busca').fill('IMP-0001');
    const row = page.locator('.erb-table tbody tr');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('IMP-0001');
    await expect(row).toContainText('END-0001');
    await expect(row).toContainText('Vivo');
    await expect(row).toContainText('5G NR');
    await expect(row).toContainText('Ativa');
    await expect(row).toContainText('São Paulo/SP');

    await row.locator('.erb-name-link').click();
    const details = page.locator('#erb-details-page');
    await expect(details).toBeVisible();
    await expect(details).toContainText('IHS Towers');
    await expect(details).toContainText('IHS-0001');
    await expect(details).toContainText('01310-100');
    await expect(details).toContainText('15/03/2024');
    await expect(details).toContainText('Rooftop · 42 m');
    await expect(details).toContainText('-23,550500°');
    await expect(details).toContainText('23° 33\' 01,8" S');
    await expect(details).toContainText('-46,633300°');
    await expect(details).toContainText('46° 37\' 59,88" W');
    await expect(details).toContainText('700 MHz, 2,1 GHz');
    await expect(details).toContainText('Linha importada; com "aspas" e ponto e vírgula.');
    await details.getByRole('button', { name: 'Voltar para estações' }).click();
    await expect(page.locator('#erb-details-page')).toHaveCount(0);
  });

  test('cancelar durante o envio interrompe os próximos lotes e mostra o status cancelado', async ({ page }) => {
    await openImportPage(page);

    const lines = Array.from({ length: 100 }, (_, index) => csvRow(validData(index + 1)));
    await uploadCsv(page, 'lote-grande.csv', csvText(lines));

    await expect(page.locator('.erb-import-status__tag')).toHaveText('Pronto para importar');
    await page.getByRole('button', { name: 'Importar 100 linhas' }).click();
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Importando');

    // Solicita o cancelamento ainda durante o primeiro lote: ele é concluído e
    // os lotes seguintes não são iniciados.
    await page.getByRole('button', { name: 'Cancelar importação' }).click();

    await expect(page.locator('.erb-import-status__tag')).toHaveText('Cancelado', { timeout: 15000 });
    const importedCounter = page
      .locator('.erb-import-counter', { hasText: 'Importadas' })
      .locator('.erb-import-counter__value');
    const imported = Number(await importedCounter.textContent());
    expect(imported).toBeGreaterThanOrEqual(25);
    expect(imported).toBeLessThan(100);
    expect(imported % 25).toBe(0);

    const pendingValue = await page
      .locator('.erb-import-counter', { hasText: 'Pendentes' })
      .locator('.erb-import-counter__value')
      .textContent();
    expect(Number(pendingValue)).toBe(100 - imported);
    await expect(
      page.locator('.erb-import-counter', { hasText: 'Total de linhas' }).locator('.erb-import-counter__value')
    ).toHaveText('100');
    await expect(
      page.locator('.erb-import-counter', { hasText: 'Com erro' }).locator('.erb-import-counter__value')
    ).toHaveText('0');
    await expect(page.locator('.erb-import-status')).toContainText(
      `Importação cancelada. ${imported} ERBs importadas até o momento; ${100 - imported} linhas ficaram pendentes.`
    );
    await expect(page.getByRole('button', { name: 'Cancelar importação' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Nova importação' })).toBeVisible();

    // Ao voltar, somente as linhas processadas antes do cancelamento foram adicionadas.
    await page.getByRole('button', { name: 'Voltar para estações' }).click();
    await expect(page.locator('.erb-stat__value').first()).toHaveText(String(22 + imported));
  });

  test('arquivo inválido exibe status de erro e permite tentar novamente com outro arquivo', async ({ page }) => {
    await openImportPage(page);

    // Sem colunas obrigatórias.
    await uploadCsv(page, 'invalido.csv', 'Site ID;End ID\r\nSPO-1;END-1\r\n');
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Erro');
    await expect(page.locator('.erb-import-fatal')).toContainText('Colunas obrigatórias ausentes');
    await expect(page.locator('.erb-import-fatal')).toContainText('Operadora');
    await expect(page.locator('.erb-import-preview-table')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Importar \d+ linhas?/ })).toHaveCount(0);
    await expect(
      page.locator('.erb-import-counter', { hasText: 'Total de linhas' }).locator('.erb-import-counter__value')
    ).toHaveText('0');

    // Formato não suportado.
    await page.locator('.erb-import-uploader input[type="file"]').setInputFiles({
      name: 'erbs.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('conteúdo qualquer', 'utf8'),
    });
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Erro');
    await expect(page.locator('.erb-import-fatal')).toContainText('Formato de arquivo não suportado');

    // Um arquivo válido depois do erro volta para "Pronto para importar" e pode ser importado.
    const validLine = csvRow({
      ...validData(1),
      siteId: 'OK-0001',
      endId: 'END-OK1',
    });
    await uploadCsv(page, 'valido.csv', csvText([validLine]));
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Pronto para importar');
    await expect(page.locator('.erb-import-fatal')).toHaveCount(0);
    await expect(page.locator('.erb-import-summary')).toContainText('1 linha de dados');

    await page.getByRole('button', { name: 'Importar 1 linha' }).click();
    await expect(page.locator('.erb-import-status__tag')).toHaveText('Concluído', {
      timeout: 10000,
    });
    await expect(page.locator('.erb-import-status')).toContainText('1 ERB importada com sucesso.');
    await expect(page.locator('.erb-import-errors')).toHaveCount(0);

    await page.getByRole('button', { name: 'Voltar para estações' }).click();
    await expect(page.locator('.erb-stat__value').first()).toHaveText('23');
    await page.locator('#filtro-busca').fill('OK-0001');
    await expect(page.locator('.erb-table tbody tr')).toHaveCount(1);
    await expect(page.locator('.erb-table tbody tr')).toContainText('END-OK1');
  });
});
