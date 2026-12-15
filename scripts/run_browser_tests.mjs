// Ejecuta todas las pruebas de navegador (Chrome headless) una tras otra.
// Necesita el servidor en marcha y un build reciente:
//   npm run build
//   npm run dev -- --port 3042
//   npm run test:browser            (o: npm run test:browser -- http://localhost:3040/)
// Otro navegador Chromium: variable de entorno CHROME_PATH con la ruta a su ejecutable (Edge, Brave…).
import { spawnSync } from 'child_process';
import path from 'path';

const appUrl = process.argv[2] || 'http://localhost:3042/';
const shots = (name) => path.join(process.env.TEMP || '.', 'safad_' + name);

const SUITES = [
  ['verify_empty_initial_state_browser.mjs', appUrl],
  ['test_browser_ui.mjs', appUrl],
  ['verify_storage_migration_browser.mjs', appUrl],
  ['verify_failclosed_browser.mjs', appUrl],
  ['verify_history_browser.mjs', appUrl],
  ['verify_multitab_browser.mjs', appUrl],
  ['verify_backup_browser.mjs', appUrl],
  ['verify_linked_backup_browser.mjs', appUrl],
  ['verify_mobile_browser.mjs', appUrl],
  ['verify_scope_ui.mjs', shots('scope'), appUrl],
  ['verify_pomodoro_v31_ui.mjs', shots('pomodoro'), appUrl],
  ['test_hotfix_browser_ui.mjs'], // sirve dist/ por su cuenta
];

try {
  await fetch(appUrl);
} catch {
  console.error('No hay servidor en ' + appUrl + '. Arranca primero: npm run dev -- --port 3042');
  process.exit(1);
}

const failed = [];
for (const [file, ...args] of SUITES) {
  const run = spawnSync(process.execPath, [path.join('scripts', file), ...args], { encoding: 'utf8', timeout: 280000 });
  const output = (run.stdout || '') + (run.stderr || '');
  const summary = output.split('\n').filter((l) => /superadas|OMITIDA|COMPLETADA|FALLO|FAIL|✗/.test(l)).slice(-3);
  const ok = run.status === 0 && !summary.some((l) => /FALLO|FAIL|✗/.test(l));
  console.log((ok ? 'OK     ' : 'FALLO  ') + file + (summary.length ? '  ·  ' + summary.at(-1).trim() : ''));
  if (!ok) {
    failed.push(file);
    console.log(output.split('\n').slice(-15).join('\n'));
  }
}

console.log(failed.length ? '\nFallaron: ' + failed.join(', ') : '\nTodas las pruebas de navegador pasaron.');
process.exit(failed.length ? 1 : 0);
