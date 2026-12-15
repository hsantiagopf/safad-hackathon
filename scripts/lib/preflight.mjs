// Antes de una prueba de navegador: ¿la URL sirve ESTA app (desarrollo o build) y no otra cosa en ese puerto?
import fs from 'node:fs';

const { version } = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

export async function assertServesCurrentApp(appUrl, { sourceFile, sourceMarker }) {
  const source = await fetch(new URL(sourceFile, appUrl));
  const body = await source.text();
  if ((source.headers.get('content-type') || '').includes('javascript') && body.includes(sourceMarker)) return 'dev';

  // Build de producción: el paquete principal debe ser el del motor nuevo y de la versión del repositorio
  const html = await (await fetch(appUrl)).text();
  const script = /<script[^>]+src="([^"]*assets\/index-[^"]+\.js)"/.exec(html)?.[1];
  if (script) {
    const bundle = await (await fetch(new URL(script, appUrl))).text();
    if (bundle.includes('safad_storage_engine') && bundle.includes(version)) return 'build';
  }
  throw new Error(appUrl + ' no sirve el código actual (¿otro servidor en ese puerto o un build antiguo?)');
}
