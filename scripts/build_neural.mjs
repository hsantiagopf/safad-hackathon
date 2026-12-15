import { build } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
const result = await build({
  define: { __NEURAL_ENTRY__: 'true', __REVIEW__: String(process.env.SAFAD_HOSTED_DEMO === '1') },
  publicDir: false,
  envDir: false,
  build: {
    write: false,
    cssCodeSplit: false,
    rolldownOptions: { input: 'src/neural-demo.jsx', output: { codeSplitting: false } },
  },
});
const js = result.output.find((x) => x.type === 'chunk' && x.isEntry).code;
if (result.output.filter((x) => x.type === 'chunk').length !== 1)
  throw Error('La aplicación requiere módulos externos');
const css = result.output.find((x) => x.fileName.endsWith('.css')).source;
await writeFile(
  'dist/Safad-Neural.html',
  `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Safad Neural</title><style>${css}</style><body class="bg-surface-base text-slate-100 antialiased min-h-screen"><div id="root"></div><script type="module">${js.replaceAll('</script', '<\\/script')}</script></html>`,
);
