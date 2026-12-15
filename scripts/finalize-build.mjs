import { existsSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// O Vite gera apps-script/index.html (nome do HTML de entrada). O Apps Script
// exige que o arquivo se chame exatamente "Index.html" para que
// HtmlService.createHtmlOutputFromFile('Index') funcione em qualquer plataforma.
const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps-script');
const source = path.join(outDir, 'index.html');
const target = path.join(outDir, 'Index.html');

if (existsSync(source)) {
  renameSync(source, target);
}

if (!existsSync(target)) {
  console.error('Build não gerou apps-script/Index.html.');
  process.exit(1);
}
