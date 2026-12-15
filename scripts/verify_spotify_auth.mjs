/**
 * Verificación de la Fase 1 de Spotify (src/integrations/spotify): PKCE, redirect URIs por origen,
 * flujo de callback (anti-CSRF, caducidad, un solo uso), intercambio, refresh con rotación,
 * refresh en un único vuelo, revocación, aislamiento de almacenamiento e intercepción de /callback.
 */
import assert from 'node:assert/strict';
import { base64Url, challengeFromVerifier, generateVerifier, randomState } from '../src/integrations/spotify/pkce.js';
import { redirectUriFor, LAUNCHER_REDIRECT_URI, isSpotifyAvailable } from '../src/integrations/spotify/config.js';
import { createSpotifyAuth, AUTH_STORAGE_KEY, PKCE_STORAGE_KEY, PKCE_TTL_MS, TOKEN_URL, AUTHORIZE_URL } from '../src/integrations/spotify/auth.js';
import { getSpotifyState, setSpotifyState } from '../src/integrations/spotify/store.js';

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`✔ ${name}`);
};

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    keys: () => [...map.keys()],
    map,
  };
}

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function setup({ origin = 'http://localhost:3040', clientId = 'client123', webOrigin = '', fetchImpl, storage, session, now } = {}) {
  const calls = [];
  const changes = [];
  let clock = now ?? 1_000_000;
  const navigated = [];
  const auth = createSpotifyAuth({
    fetchImpl: async (url, init) => {
      calls.push({ url, init, params: Object.fromEntries(new URLSearchParams(init.body)) });
      return fetchImpl ? fetchImpl(url, init, calls.length) : jsonResponse(500, {});
    },
    storage: storage ?? memoryStorage(),
    session: session ?? memoryStorage(),
    now: () => clock,
    clientId,
    webOrigin,
    getOrigin: () => origin,
    navigate: (url) => navigated.push(url),
    onChange: (patch) => changes.push(patch),
  });
  return { auth, calls, changes, navigated, advance: (ms) => (clock += ms), getNow: () => clock };
}

const tokens = (overrides = {}) => ({ accessToken: 'AT1', refreshToken: 'RT1', expiresAt: 1_000_000 + 3600_000, scope: 's', ...overrides });

// --- PKCE ---
await check('PKCE: vector de RFC 7636 (apéndice B)', async () => {
  const challenge = await challengeFromVerifier('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
  assert.equal(challenge, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

await check('PKCE: verifier 43-128 caracteres base64url, state aleatorio', async () => {
  const v = generateVerifier();
  assert.ok(v.length >= 43 && v.length <= 128, `longitud ${v.length}`);
  assert.match(v, /^[A-Za-z0-9\-_]+$/);
  assert.notEqual(randomState(), randomState());
  assert.equal(base64Url(new Uint8Array([251, 255])), '-_8');
});

// --- redirect URIs ---
await check('redirectUriFor: launcher → 127.0.0.1, https → /callback, resto → null', async () => {
  assert.equal(redirectUriFor('http://localhost:3040', ''), LAUNCHER_REDIRECT_URI);
  assert.equal(redirectUriFor('https://safad.netlify.app', ''), 'https://safad.netlify.app/callback');
  assert.equal(redirectUriFor('http://127.0.0.1:3040', ''), null);
  assert.equal(redirectUriFor('http://localhost:5173', ''), null);
  assert.equal(redirectUriFor('http://example.com', ''), null);
  assert.equal(redirectUriFor(undefined, ''), null);
});

await check('redirectUriFor: con VITE_SPOTIFY_WEB_ORIGIN solo se admite ese origen web', async () => {
  const web = 'https://safad.netlify.app';
  assert.equal(redirectUriFor(web, web), web + '/callback');
  assert.equal(redirectUriFor('https://deploy-preview-3--safad.netlify.app', web), null);
  assert.equal(redirectUriFor('http://localhost:3040', web), LAUNCHER_REDIRECT_URI);
});

await check('isSpotifyAvailable: sin Client ID la integración queda inerte', async () => {
  assert.equal(isSpotifyAvailable('http://localhost:3040', '', ''), false);
  assert.equal(isSpotifyAvailable('http://localhost:3040', 'abc', ''), true);
  const { auth } = setup({ clientId: '' });
  assert.equal(auth.currentStatus(), 'unavailable');
  assert.deepEqual(await auth.beginLogin(), { ok: false, reason: 'unavailable' });
});

// --- beginLogin ---
await check('beginLogin: guarda PKCE en sessionStorage y navega a authorize con S256', async () => {
  const session = memoryStorage();
  const { auth, navigated } = setup({ session });
  const res = await auth.beginLogin();
  assert.equal(res.ok, true);
  const pending = JSON.parse(session.getItem(PKCE_STORAGE_KEY));
  const url = new URL(navigated[0]);
  assert.equal(url.origin + url.pathname, AUTHORIZE_URL);
  const q = url.searchParams;
  assert.equal(q.get('response_type'), 'code');
  assert.equal(q.get('client_id'), 'client123');
  assert.equal(q.get('redirect_uri'), LAUNCHER_REDIRECT_URI);
  assert.equal(q.get('code_challenge_method'), 'S256');
  assert.equal(q.get('state'), pending.state);
  assert.equal(q.get('code_challenge'), await challengeFromVerifier(pending.verifier));
  assert.equal(pending.redirectUri, LAUNCHER_REDIRECT_URI);
  assert.equal(q.get('scope'), 'user-read-playback-state user-modify-playback-state user-read-currently-playing');
});

// --- handleCallback ---
async function loggedInSetup(opts = {}) {
  const session = memoryStorage();
  const storage = opts.storage ?? memoryStorage();
  const ctx = setup({ ...opts, session, storage });
  await ctx.auth.beginLogin();
  const state = JSON.parse(session.getItem(PKCE_STORAGE_KEY)).state;
  return { ...ctx, session, storage, state };
}

await check('handleCallback: state distinto → rechazo sin llamada de red (anti-CSRF) y PKCE borrado', async () => {
  const { auth, calls, session, changes } = await loggedInSetup();
  const res = await auth.handleCallback({ code: 'C', state: 'otro' });
  assert.deepEqual(res, { ok: false, reason: 'state_mismatch' });
  assert.equal(calls.length, 0);
  assert.equal(session.getItem(PKCE_STORAGE_KEY), null);
  assert.equal(changes.at(-1).notice, 'auth_failed');
});

await check('handleCallback: login caducado (>10 min) → rechazo sin red', async () => {
  const { auth, calls, state, advance } = await loggedInSetup();
  advance(PKCE_TTL_MS + 1);
  assert.equal((await auth.handleCallback({ code: 'C', state })).reason, 'expired');
  assert.equal(calls.length, 0);
});

await check('handleCallback: sin login pendiente o reutilizado → rechazo', async () => {
  const { auth } = setup();
  assert.equal((await auth.handleCallback({ code: 'C', state: 'x' })).reason, 'no_pending_login');
});

await check('handleCallback: access_denied → aviso "denied"', async () => {
  const { auth, changes } = await loggedInSetup();
  assert.equal((await auth.handleCallback({ error: 'access_denied' })).reason, 'denied');
  assert.equal(changes.at(-1).notice, 'denied');
});

await check('handleCallback: intercambio correcto usa la redirect_uri de 127.0.0.1 y el verifier; guarda tokens', async () => {
  const ctx = await loggedInSetup({
    fetchImpl: async () => jsonResponse(200, { access_token: 'AT', refresh_token: 'RT', expires_in: 3600, scope: 'a b' }),
  });
  const verifier = JSON.parse(ctx.session.getItem(PKCE_STORAGE_KEY)).verifier;
  const res = await ctx.auth.handleCallback({ code: 'CODE', state: ctx.state });
  assert.deepEqual(res, { ok: true });
  const call = ctx.calls[0];
  assert.equal(call.url, TOKEN_URL);
  assert.equal(call.init.method, 'POST');
  assert.deepEqual(call.params, {
    grant_type: 'authorization_code',
    code: 'CODE',
    redirect_uri: LAUNCHER_REDIRECT_URI,
    client_id: 'client123',
    code_verifier: verifier,
  });
  const saved = JSON.parse(ctx.storage.getItem(AUTH_STORAGE_KEY));
  assert.equal(saved.accessToken, 'AT');
  assert.equal(saved.refreshToken, 'RT');
  assert.equal(saved.expiresAt, ctx.getNow() + 3600_000);
  assert.deepEqual(ctx.changes.map((c) => c.status), ['connecting', 'connected']);
  // Un solo uso: el mismo callback otra vez se rechaza
  assert.equal((await ctx.auth.handleCallback({ code: 'CODE', state: ctx.state })).reason, 'no_pending_login');
});

await check('handleCallback: Spotify rechaza el intercambio o falla la red → exchange_failed, sin tokens', async () => {
  for (const fetchImpl of [async () => jsonResponse(400, { error: 'invalid_grant' }), async () => { throw new Error('offline'); }]) {
    const ctx = await loggedInSetup({ fetchImpl });
    const res = await ctx.auth.handleCallback({ code: 'C', state: ctx.state });
    assert.equal(res.reason, 'exchange_failed');
    assert.equal(ctx.storage.getItem(AUTH_STORAGE_KEY), null);
    assert.equal(ctx.changes.at(-1).status, 'disconnected');
  }
});

await check('Aislamiento: solo se escriben claves propias de Spotify; los datos existentes quedan intactos', async () => {
  const existing = {
    safad_parciales_countdown_data_v2: '{"exams":[1,2,3]}',
    pomodoro_config: '{"focusMinutes":25}',
  };
  const storage = memoryStorage(existing);
  const ctx = await loggedInSetup({
    storage,
    fetchImpl: async () => jsonResponse(200, { access_token: 'AT', refresh_token: 'RT', expires_in: 3600 }),
  });
  await ctx.auth.handleCallback({ code: 'C', state: ctx.state });
  ctx.auth.disconnect();
  for (const [k, v] of Object.entries(existing)) assert.equal(storage.getItem(k), v);
  assert.deepEqual(storage.keys().sort(), Object.keys(existing).sort());
});

// --- refresh ---
await check('getValidAccessToken: token vigente → sin red', async () => {
  const storage = memoryStorage({ [AUTH_STORAGE_KEY]: JSON.stringify(tokens()) });
  const { auth, calls } = setup({ storage });
  assert.equal(await auth.getValidAccessToken(), 'AT1');
  assert.equal(calls.length, 0);
});

await check('getValidAccessToken: < 60 s para caducar → refresh y guarda el refresh token rotado', async () => {
  const storage = memoryStorage({ [AUTH_STORAGE_KEY]: JSON.stringify(tokens({ expiresAt: 1_000_000 + 30_000 })) });
  const { auth, calls } = setup({
    storage,
    fetchImpl: async () => jsonResponse(200, { access_token: 'AT2', refresh_token: 'RT2', expires_in: 3600 }),
  });
  assert.equal(await auth.getValidAccessToken(), 'AT2');
  assert.deepEqual(calls[0].params, { grant_type: 'refresh_token', refresh_token: 'RT1', client_id: 'client123' });
  const saved = JSON.parse(storage.getItem(AUTH_STORAGE_KEY));
  assert.equal(saved.refreshToken, 'RT2');
});

await check('getValidAccessToken: sin refresh_token en la respuesta conserva el anterior', async () => {
  const storage = memoryStorage({ [AUTH_STORAGE_KEY]: JSON.stringify(tokens({ expiresAt: 0 })) });
  const { auth } = setup({ storage, fetchImpl: async () => jsonResponse(200, { access_token: 'AT2', expires_in: 3600 }) });
  assert.equal(await auth.getValidAccessToken(), 'AT2');
  assert.equal(JSON.parse(storage.getItem(AUTH_STORAGE_KEY)).refreshToken, 'RT1');
});

await check('getValidAccessToken: llamadas simultáneas comparten un único refresh', async () => {
  const storage = memoryStorage({ [AUTH_STORAGE_KEY]: JSON.stringify(tokens({ expiresAt: 0 })) });
  let release;
  const gate = new Promise((r) => (release = r));
  const { auth, calls } = setup({
    storage,
    fetchImpl: async () => {
      await gate;
      return jsonResponse(200, { access_token: 'AT2', refresh_token: 'RT2', expires_in: 3600 });
    },
  });
  const all = Promise.all([auth.getValidAccessToken(), auth.getValidAccessToken(), auth.getValidAccessToken()]);
  release();
  assert.deepEqual(await all, ['AT2', 'AT2', 'AT2']);
  assert.equal(calls.length, 1);
});

await check('getValidAccessToken: forceRefresh (tras un 401) renueva aunque no haya caducado', async () => {
  const storage = memoryStorage({ [AUTH_STORAGE_KEY]: JSON.stringify(tokens()) });
  const { auth, calls } = setup({ storage, fetchImpl: async () => jsonResponse(200, { access_token: 'AT2', expires_in: 3600 }) });
  assert.equal(await auth.getValidAccessToken({ forceRefresh: true }), 'AT2');
  assert.equal(calls.length, 1);
});

await check('Revocación: invalid_grant → borra tokens y pasa a disconnected con aviso', async () => {
  const storage = memoryStorage({ [AUTH_STORAGE_KEY]: JSON.stringify(tokens({ expiresAt: 0 })) });
  const { auth, changes } = setup({ storage, fetchImpl: async () => jsonResponse(400, { error: 'invalid_grant' }) });
  assert.equal(await auth.getValidAccessToken(), null);
  assert.equal(storage.getItem(AUTH_STORAGE_KEY), null);
  assert.deepEqual(changes.at(-1), { status: 'disconnected', notice: 'revoked' });
});

await check('Multi-pestaña: invalid_grant porque otra pestaña ya rotó el token → usa el nuevo, no desconecta', async () => {
  const storage = memoryStorage({ [AUTH_STORAGE_KEY]: JSON.stringify(tokens({ expiresAt: 0 })) });
  const { auth, changes } = setup({
    storage,
    fetchImpl: async () => {
      storage.setItem(AUTH_STORAGE_KEY, JSON.stringify(tokens({ accessToken: 'AT_OTHER', refreshToken: 'RT_OTHER' })));
      return jsonResponse(400, { error: 'invalid_grant' });
    },
  });
  assert.equal(await auth.getValidAccessToken(), 'AT_OTHER');
  assert.equal(changes.length, 0);
});

await check('Error transitorio (red/5xx) en el refresh → null pero conserva la sesión', async () => {
  for (const fetchImpl of [async () => jsonResponse(503, {}), async () => { throw new Error('offline'); }]) {
    const storage = memoryStorage({ [AUTH_STORAGE_KEY]: JSON.stringify(tokens({ expiresAt: 0 })) });
    const { auth, changes } = setup({ storage, fetchImpl });
    assert.equal(await auth.getValidAccessToken(), null);
    assert.ok(storage.getItem(AUTH_STORAGE_KEY));
    assert.equal(changes.length, 0);
  }
});

await check('Datos corruptos en el almacenamiento → se tratan como desconectado, sin excepciones', async () => {
  const storage = memoryStorage({ [AUTH_STORAGE_KEY]: '{no es json' });
  const { auth } = setup({ storage });
  assert.equal(auth.currentStatus(), 'disconnected');
  assert.equal(await auth.getValidAccessToken(), null);
});

await check('Almacenamiento bloqueado (getItem/setItem lanzan) → beginLogin falla limpio', async () => {
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  const { auth, navigated } = setup({ storage: throwing, session: throwing });
  assert.equal(auth.currentStatus(), 'disconnected');
  assert.deepEqual(await auth.beginLogin(), { ok: false, reason: 'storage_unavailable' });
  assert.equal(navigated.length, 0);
});

// --- store ---
await check('store: notifica solo cuando cambia algo', async () => {
  const { subscribeSpotify } = await import('../src/integrations/spotify/store.js');
  let n = 0;
  const off = subscribeSpotify(() => n++);
  setSpotifyState({ status: 'disconnected', notice: null });
  setSpotifyState({ status: 'disconnected', notice: null });
  setSpotifyState({ status: 'connected' });
  off();
  assert.equal(n, 2);
  assert.equal(getSpotifyState().status, 'connected');
});

// --- interceptSpotifyCallback (bootstrap) ---
globalThis.window = { location: {}, history: {}, addEventListener() {} };
const { interceptSpotifyCallback } = await import('../src/integrations/spotify/bootstrap.js');

function fakeLocation(href) {
  const u = new URL(href);
  const replaced = [];
  return { loc: { pathname: u.pathname, search: u.search, hostname: u.hostname, port: u.port, replace: (x) => replaced.push(x) }, replaced };
}

await check('interceptSpotifyCallback: ruta normal → none', async () => {
  const { loc } = fakeLocation('http://localhost:3040/');
  assert.equal(interceptSpotifyCallback(loc, { replaceState() { throw new Error('no'); } }, {}), 'none');
});

await check('interceptSpotifyCallback: 127.0.0.1:3040/callback → rebota a localhost conservando la query y no renderiza', async () => {
  const { loc, replaced } = fakeLocation('http://127.0.0.1:3040/callback?code=a%2Bb&state=s1');
  assert.equal(interceptSpotifyCallback(loc, {}, {}), 'bounced');
  assert.deepEqual(replaced, ['http://localhost:3040/callback?code=a%2Bb&state=s1']);
});

await check('interceptSpotifyCallback: localhost/callback → limpia la URL y lanza el intercambio una sola vez', async () => {
  const { loc } = fakeLocation('http://localhost:3040/callback?code=a%2Bb&state=s1');
  const replaceCalls = [];
  const hist = { replaceState: (...a) => replaceCalls.push(a) };
  const received = [];
  const auth = { handleCallback: async (p) => received.push(p) };
  assert.equal(interceptSpotifyCallback(loc, hist, auth), 'handled');
  assert.equal(interceptSpotifyCallback(loc, hist, auth), 'handled');
  assert.deepEqual(replaceCalls[0], [null, '', '/']);
  assert.deepEqual(received, [{ code: 'a+b', state: 's1', error: null }]);
});

console.log(`\n${passed} comprobaciones de Spotify (Fase 1) superadas.`);
