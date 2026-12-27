import { defineConfig } from 'vite';
// base relative: เปิดได้ทั้งจาก sub-folder, artifact host หรือ static server ใด ๆ
export default defineConfig({
  base: './', plugins: [{ name: 'strip-crossorigin', enforce: 'post', transformIndexHtml: h => h.replace(/ crossorigin(?= (src|href)="\.\/)/g, '') }],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500, assetsInlineLimit: 8192 },
});
