/**
 * Verificación de la Fase 2 de Spotify: parser de playlists, ajustes, cliente de la Web API
 * (401/403/404/429/red/timeout sin excepciones) y sincronización Pomodoro → Spotify.
 */
import assert from 'node:assert/strict';
import { parsePlaylistUri, playlistUrlFromUri } from '../src/integrations/spotify/playlist.js';
import { normalizeSettings, loadSpotifySettings, SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS } from '../src/integrations/spotify/settings.js';
import { createSpotifyClient, API_BASE } from '../src/integrations/spotify/client.js';
import { decideAction, pickDevice, createPomodoroSync, NO_DEVICE_NOTICE_COOLDOWN_MS } from '../src/integrations/spotify/sync.js';

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`✔ ${name}`);
};

const PL = 'spotify:playlist:37i9dQZF1DX8NTLI2TtZa6';
const OTHER = 'spotify:playlist:0000000000000000000000';

// --- playlist ---
await check('parsePlaylistUri: URL con ?si=, intl-es, URI y entradas inválidas', async () => {
  assert.equal(parsePlaylistUri('https://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6?si=abc123'), PL);
  assert.equal(parsePlaylistUri('  https://open.spotify.com/intl-es/playlist/37i9dQZF1DX8NTLI2TtZa6  '), PL);
  assert.equal(parsePlaylistUri('https://open.spotify.com/intl-pt-br/playlist/37i9dQZF1DX8NTLI2TtZa6/'), PL);
  assert.equal(parsePlaylistUri(PL), PL);
  for (const bad of ['', null, 'hola', 'https://open.spotify.com/album/37i9dQZF1DX8NTLI2TtZa6', 'http://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6', 'https://evil.com/playlist/37i9dQZF1DX8NTLI2TtZa6', 'spotify:playlist:corto', 'https://open.spotify.com.evil.com/playlist/37i9dQZF1DX8NTLI2TtZa6']) {
    assert.equal(parsePlaylistUri(bad), null, String(bad));
  }
  assert.equal(playlistUrlFromUri(PL), 'https://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6');
  assert.equal(playlistUrlFromUri('x'), null);
});

// --- settings ---
await check('settings: valores por defecto y normalización de datos corruptos', async () => {
  assert.deepEqual(normalizeSettings(null), { ...DEFAULT_SETTINGS });
  assert.deepEqual(normalizeSettings({ playlistUri: 'https://x', autoPlay: false, control: 'raro' }), { playlistUri: null, autoPlay: false, autoPause: true, control: 'unknown', zenCardMode: 'hide' });
  const storage = { getItem: (k) => (k === SETTINGS_STORAGE_KEY ? '{roto' : null) };
  assert.deepEqual(loadSpotifySettings(storage), { ...DEFAULT_SETTINGS });
  assert.equal(normalizeSettings({ zenCardMode: 'dim' }).zenCardMode, 'dim');
  assert.equal(normalizeSettings({ zenCardMode: 'raro' }).zenCardMode, 'hide');
  assert.deepEqual(loadSpotifySettings({ getItem() { throw new Error('blocked'); } }), { ...DEFAULT_SETTINGS });
});

// --- client ---
function res(status, body, headers = {}) {
  return { status, ok: status >= 200 && status < 300, json: async () => (body === undefined ? Promise.reject(new Error('no body')) : body), headers: { get: (k) => headers[k] ?? null } };
}

function clientWith(responses, { tokens = ['T1', 'T2'], now = () => 0 } = {}) {
  const calls = [];
  const tokenCalls = [];
  let expired = 0;
  const auth = {
    getValidAccessToken: async (opts = {}) => {
      tokenCalls.push(opts);
      return opts.forceRefresh ? tokens[1] : tokens[0];
    },
    expireSession: () => expired++,
  };
  const queue = [...responses];
  const client = createSpotifyClient({
    auth,
    now,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      const next = queue.shift();
      if (next instanceof Error) throw next;
      return typeof next === 'function' ? next(url, init) : next;
    },
  });
  return { client, calls, tokenCalls, expiredCount: () => expired };
}

await check('client: play con context_uri y device_id construye la petición correcta', async () => {
  const { client, calls } = clientWith([res(204)]);
  const r = await client.play({ contextUri: PL, deviceId: 'dev1' });
  assert.deepEqual(r, { ok: true, status: 204, reason: 'ok', data: null });
  assert.equal(calls[0].url, `${API_BASE}/me/player/play?device_id=dev1`);
  assert.equal(calls[0].init.method, 'PUT');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer T1');
  assert.deepEqual(JSON.parse(calls[0].init.body), { context_uri: PL });
});

await check('client: play sin contexto (reanudar) no envía cuerpo; 204 de /me/player → data null', async () => {
  const { client, calls } = clientWith([res(204), res(204)]);
  await client.play();
  assert.equal(calls[0].url, `${API_BASE}/me/player/play`);
  assert.equal(calls[0].init.body, undefined);
  const st = await client.getPlaybackState();
  assert.equal(st.ok, true);
  assert.equal(st.data, null);
});

await check('client: 404 NO_ACTIVE_DEVICE y 403 PREMIUM_REQUIRED → reason normalizada', async () => {
  const { client } = clientWith([
    res(404, { error: { status: 404, message: 'Player command failed: No active device found', reason: 'NO_ACTIVE_DEVICE' } }),
    res(403, { error: { status: 403, message: 'Player command failed: Premium required', reason: 'PREMIUM_REQUIRED' } }),
    res(404, { error: { status: 404, message: 'Player command failed: No active device found' } }),
    res(403, { error: { status: 403, message: 'User not registered in the Developer Dashboard' } }),
    res(500, undefined),
  ]);
  assert.equal((await client.play()).reason, 'NO_ACTIVE_DEVICE');
  assert.equal((await client.play()).reason, 'PREMIUM_REQUIRED');
  assert.equal((await client.play()).reason, 'NO_ACTIVE_DEVICE');
  assert.equal((await client.play()).reason, 'not_allowlisted');
  assert.equal((await client.play()).reason, 'http_500');
});

await check('client: 401 → refresh forzado y un reintento con el token nuevo', async () => {
  const { client, calls, tokenCalls } = clientWith([res(401, {}), res(204)]);
  const r = await client.pause();
  assert.equal(r.ok, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].init.headers.Authorization, 'Bearer T2');
  assert.deepEqual(tokenCalls[1], { forceRefresh: true });
});

await check('client: 401 persistente → la sesión se da por caducada', async () => {
  const { client, expiredCount } = clientWith([res(401, {}), res(401, {})]);
  assert.equal((await client.pause()).reason, 'unauthorized');
  assert.equal(expiredCount(), 1);
});

await check('client: 429 respeta Retry-After y bloquea las peticiones hasta entonces', async () => {
  let t = 1000;
  const { client, calls } = clientWith([res(429, {}, { 'Retry-After': '3' }), res(204)], { now: () => t });
  assert.equal((await client.pause()).reason, 'rate_limited');
  t += 2999;
  assert.equal((await client.pause()).reason, 'rate_limited');
  assert.equal(calls.length, 1, 'sin petición durante el bloqueo');
  t += 2;
  assert.equal((await client.pause()).ok, true);
});

await check('client: error de red, timeout (abort) o sin token → nunca lanza', async () => {
  const { client } = clientWith([new Error('offline'), Object.assign(new Error('aborted'), { name: 'AbortError' })]);
  assert.equal((await client.pause()).reason, 'network');
  assert.equal((await client.getDevices()).reason, 'network');
  const noToken = createSpotifyClient({ auth: { getValidAccessToken: async () => null }, fetchImpl: async () => { throw new Error('no debería llamarse'); } });
  assert.equal((await noToken.pause()).reason, 'no_token');
  const brokenAuth = createSpotifyClient({ auth: { getValidAccessToken: async () => { throw new Error('boom'); } } });
  assert.equal((await brokenAuth.pause()).reason, 'network');
});

// --- decideAction ---
const S = (mode, isRunning, isSimulationMode = false) => ({ mode, isRunning, isSimulationMode });

await check('decideAction: inicio, reanudación, descanso, overtime, simulación y carga inicial', async () => {
  assert.equal(decideAction(null, S('focus', true)), null, 'carga de la app');
  assert.equal(decideAction(S('focus', false), S('focus', true)), 'ensurePlaying', 'inicio');
  assert.equal(decideAction(S('shortBreak', true), S('focus', true)), 'ensurePlaying', 'descanso → foco automático');
  assert.equal(decideAction(S('focus', true), S('focus', false)), null, 'pausa manual del Pomodoro no pausa la música');
  assert.equal(decideAction(S('focus', true), S('focus', true)), null, 'overtime / sin cambios');
  assert.equal(decideAction(S('focus', true), S('shortBreak', false)), 'pause');
  assert.equal(decideAction(S('focus', false), S('longBreak', true)), 'pause');
  assert.equal(decideAction(S('shortBreak', false), S('shortBreak', true)), null, 'iniciar el descanso');
  assert.equal(decideAction(S('shortBreak', true), S('focus', false)), null, 'fin del descanso sin auto-inicio');
  assert.equal(decideAction(S('focus', false), S('focus', true, true)), null, 'simulación');
});

await check('pickDevice: activo > ordenador > primero; ignora restringidos', async () => {
  assert.equal(pickDevice([{ id: 'a', type: 'Smartphone' }, { id: 'b', type: 'Computer' }]).id, 'b');
  assert.equal(pickDevice([{ id: 'a', type: 'Smartphone' }, { id: 'c', is_active: true }]).id, 'c');
  assert.equal(pickDevice([{ id: 'r', is_restricted: true }]), null);
  assert.equal(pickDevice(undefined), null);
});

// --- runner ---
function syncWith(clientImpl, settings = {}) {
  let s = { ...DEFAULT_SETTINGS, playlistUri: PL, ...settings };
  const notices = [];
  const log = [];
  let t = 0;
  const wrap = Object.fromEntries(Object.entries(clientImpl).map(([k, fn]) => [k, async (...a) => { log.push([k, ...a]); return fn(...a); }]));
  const sync = createPomodoroSync({
    client: wrap,
    getSettings: () => s,
    setControl: (control) => (s = { ...s, control }),
    notify: (k) => notices.push(k),
    now: () => t,
  });
  return { sync, log, notices, settings: () => s, advance: (ms) => (t += ms) };
}
const ok = (data = null) => ({ ok: true, status: data ? 200 : 204, reason: 'ok', data });
const fail = (status, reason) => ({ ok: false, status, reason, data: null });
const DEVICE = { id: 'dev1', is_active: true, type: 'Computer' };

await check('ensurePlaying: si ya suena algo (otra playlist o podcast) no lo toca', async () => {
  const { sync, log } = syncWith({ getPlaybackState: async () => ok({ is_playing: true, device: DEVICE, context: { uri: OTHER } }) });
  assert.equal(await sync.dispatch('ensurePlaying'), 'already_playing');
  assert.deepEqual(log.map((l) => l[0]), ['getPlaybackState']);
});

await check('ensurePlaying: pausado en la misma playlist → reanuda sin volver al principio', async () => {
  const { sync, log, settings } = syncWith({
    getPlaybackState: async () => ok({ is_playing: false, device: DEVICE, context: { uri: PL } }),
    play: async () => ok(),
  });
  assert.equal(await sync.dispatch('ensurePlaying'), 'resumed');
  assert.deepEqual(log[1], ['play', {}]);
  assert.equal(settings().control, 'ok');
});

await check('ensurePlaying: pausado en otra cosa → empieza la playlist configurada', async () => {
  const { sync, log } = syncWith({
    getPlaybackState: async () => ok({ is_playing: false, device: DEVICE, context: { uri: OTHER } }),
    play: async () => ok(),
  });
  assert.equal(await sync.dispatch('ensurePlaying'), 'started');
  assert.deepEqual(log[1], ['play', { contextUri: PL }]);
});

await check('ensurePlaying: sin dispositivo activo (204) → elige uno disponible y reproduce ahí', async () => {
  const { sync, log, notices } = syncWith({
    getPlaybackState: async () => ok(null),
    getDevices: async () => ok({ devices: [{ id: 'phone', type: 'Smartphone' }, { id: 'pc', type: 'Computer' }] }),
    play: async () => ok(),
  });
  assert.equal(await sync.dispatch('ensurePlaying'), 'started_on_device');
  assert.deepEqual(log.at(-1), ['play', { contextUri: PL, deviceId: 'pc' }]);
  assert.equal(notices.length, 0);
});

await check('ensurePlaying: 404 NO_ACTIVE_DEVICE sin dispositivos → un solo aviso cada 10 min', async () => {
  const ctx = syncWith({
    getPlaybackState: async () => ok({ is_playing: false, device: DEVICE, context: null }),
    play: async () => fail(404, 'NO_ACTIVE_DEVICE'),
    getDevices: async () => ok({ devices: [] }),
  });
  assert.equal(await ctx.sync.dispatch('ensurePlaying'), 'no_device');
  assert.equal(await ctx.sync.dispatch('ensurePlaying'), 'no_device');
  assert.deepEqual(ctx.notices, ['no_device']);
  ctx.advance(NO_DEVICE_NOTICE_COOLDOWN_MS);
  await ctx.sync.dispatch('ensurePlaying');
  assert.deepEqual(ctx.notices, ['no_device', 'no_device']);
});

await check('Cuenta Free: PREMIUM_REQUIRED → control bloqueado y no se envían más comandos ni avisos', async () => {
  const ctx = syncWith({
    getPlaybackState: async () => ok({ is_playing: false, device: DEVICE, context: null }),
    play: async () => fail(403, 'PREMIUM_REQUIRED'),
  });
  assert.equal(await ctx.sync.dispatch('ensurePlaying'), 'play_PREMIUM_REQUIRED');
  assert.equal(ctx.settings().control, 'premium_required');
  const before = ctx.log.length;
  assert.equal(await ctx.sync.dispatch('ensurePlaying'), 'skipped');
  assert.equal(await ctx.sync.dispatch('pause'), 'skipped');
  assert.equal(ctx.log.length, before);
  assert.equal(ctx.notices.length, 0);
});

await check('Sin playlist o auto-play apagado → no hace nada', async () => {
  const boom = { getPlaybackState: async () => { throw new Error('no debería llamarse'); } };
  assert.equal(await syncWith(boom, { playlistUri: null }).sync.dispatch('ensurePlaying'), 'skipped');
  assert.equal(await syncWith(boom, { autoPlay: false }).sync.dispatch('ensurePlaying'), 'skipped');
  assert.equal(await syncWith(boom, { autoPause: false }).sync.dispatch('pause'), 'skipped');
});

await check('pause: solo pausa si está sonando', async () => {
  const playing = syncWith({ getPlaybackState: async () => ok({ is_playing: true, device: DEVICE }), pause: async () => ok() });
  assert.equal(await playing.sync.dispatch('pause'), 'paused');
  const idle = syncWith({ getPlaybackState: async () => ok(null), pause: async () => { throw new Error('no'); } });
  assert.equal(await idle.sync.dispatch('pause'), 'not_playing');
});

await check('Rate limit o red al consultar el estado → se omite el comando sin errores', async () => {
  const ctx = syncWith({ getPlaybackState: async () => fail(429, 'rate_limited'), play: async () => { throw new Error('no'); } });
  assert.equal(await ctx.sync.dispatch('ensurePlaying'), 'state_rate_limited');
  assert.equal(await ctx.sync.dispatch('pause'), 'not_playing');
});

await check('Cola: gana la última intención; una excepción del cliente no rompe la cola', async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const ctx = syncWith({
    getPlaybackState: async () => {
      await gate;
      return ok({ is_playing: true, device: DEVICE });
    },
    pause: async () => ok(),
  });
  const first = ctx.sync.dispatch('pause');
  await new Promise((r) => setImmediate(r)); // la primera ya está en vuelo
  const second = ctx.sync.dispatch('ensurePlaying');
  const third = ctx.sync.dispatch('pause');
  release();
  assert.equal(await first, 'paused');
  assert.equal(await second, 'superseded');
  assert.equal(await third, 'paused');

  // Ráfaga síncrona (p. ej. foco → descanso → foco en el mismo instante): solo corre la última
  const burst = syncWith({ getPlaybackState: async () => ok({ is_playing: true, device: DEVICE }), pause: async () => ok() });
  const a = burst.sync.dispatch('ensurePlaying');
  const b = burst.sync.dispatch('pause');
  assert.deepEqual([await a, await b], ['superseded', 'paused']);

  const throwing = syncWith({ getPlaybackState: async () => { throw new Error('boom'); } });
  assert.equal(await throwing.sync.dispatch('pause'), 'error');
  assert.equal(await throwing.sync.dispatch('ensurePlaying'), 'error');
});

console.log(`\n${passed} comprobaciones de Spotify (Fase 2) superadas.`);
