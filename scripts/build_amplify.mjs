import { build } from 'vite';
import { tmpdir } from 'node:os';
import { readFile, readdir, writeFile, mkdtemp, cp, lstat, rm } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { packageServer } from '@aws-amplifygen3/adapter-nodejs';
import { resolve } from 'node:path';

process.env.VITE_NEURAL = '1';
process.env.SAFAD_HOSTED_DEMO = '1';
delete process.env.SAFAD_BEDROCK;
await build({ publicDir: false, envDir: false, define: { __REVIEW__: 'true' }, build: { emptyOutDir: true } });
await import('./build_neural.mjs');

const html = await readFile('dist/index.html', 'utf8');
const script = html.match(/<script[^>]+src="(\/assets\/[^"]+\.js)"/)?.[1];
assert.ok(script, 'Falta la entrada de Safad');
const main = await readFile('dist' + script, 'utf8');
assert.ok(main.includes('Nueva materia'), 'Falta Neural en Temario');
assert.ok(main.includes('Empezar a estudiar'), 'Falta la vista Hoy');
assert.ok((await readFile('dist/Safad-Neural.html', 'utf8')).includes('Nueva materia'));
for (const file of await readdir('dist', { recursive: true, withFileTypes: true })) {
  if (file.isDirectory()) continue;
  assert.match(file.name, /^(?:index\.html|Safad-Neural\.html|[\w.-]+\.(?:js|css))$/);
  const content = await readFile(file.parentPath + '/' + file.name, 'utf8');
  assert.ok(!/qwen\.qwen3|AWS_SECRET_ACCESS_KEY|SAFAD_ACCESS_KEY/.test(content), file.name);
}
// OneDrive en Windows puede mantener abierto el directorio de staging del adaptador.
const temporary = process.platform === 'win32' ? await mkdtemp(resolve(tmpdir(), 'safad-build-')) : null;
const outputDir = temporary ? resolve(temporary, 'bundle') : resolve('.amplify');
await packageServer({
  projectRoot: process.cwd(),
  outputDir,
  staticAssetsDir: 'dist',
  servers: { default: { entrypoint: 'server/amplify.js', routes: ['/api'] } },
});
const path = resolve(outputDir, 'deployment-manifest.json');
const manifest = JSON.parse(await readFile(path, 'utf8'));
manifest.routes.unshift({ source: '^/callback$', target: { kind: 'rewrite', targetUri: '/index.html' } });
await writeFile(path, JSON.stringify(manifest, null, 2));
if (temporary) {
  const target = resolve('.amplify');
  // El adaptador genera únicamente estos tres elementos. Publicar el manifiesto al final.
  const root = await lstat(target).catch(error=>{
    if(error.code!=='ENOENT') throw error;
    return null;
  });
  if (root) {
    assert(root.isDirectory() && !root.isSymbolicLink(), 'Destino de Amplify no válido');
    const entries=await readdir(target);
    assert(entries.every(name=>['static','compute','deployment-manifest.json'].includes(name)), 'Contenido ajeno en .amplify');
    await rm(resolve(target,'deployment-manifest.json'), {force:true});
    for (const name of ['compute','static']) {
      const dir=resolve(target,name);
      if(entries.includes(name)){
        assert(!(await lstat(dir)).isSymbolicLink(), 'Salida enlazada');
        await rm(dir,{recursive:true,maxRetries:4});
      }
    }
  }
  for (const name of ['compute','static','deployment-manifest.json']) {
    await cp(resolve(outputDir,name),resolve(target,name),{recursive:true,errorOnExist:true,force:false});
  }
  await rm(temporary,{recursive:true,maxRetries:4});
}
