import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// O build gera um único apps-script/Index.html com JS, CSS e fontes embutidos.
// O Apps Script serve esse arquivo via HtmlService.createHtmlOutputFromFile('Index').
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    outDir: 'apps-script',
    // apps-script/ também contém Code.gs e appsscript.json, que não podem ser apagados.
    emptyOutDir: false,
    target: 'es2020',
    chunkSizeWarningLimit: 6000,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
