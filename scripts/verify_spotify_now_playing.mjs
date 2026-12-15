/**
 * Verificación de la Fase 3 de Spotify ("Ahora suena" en el Modo Zen): normalización de la respuesta,
 * cálculo del siguiente sondeo, progreso estimado y ciclo de vida del sondeo (start/stop/429/sin sesión).
 */
import assert from 'node:assert/strict';
import {
  normalizeNowPlaying,
  nextPollDelay,
  estimateProgressMs,
  createNowPlayingPoller,
  MIN_POLL_MS,
  IDLE_POLL_MS,
  RATE_LIMIT_MIN_MS,
} from '../src/integrations/spotify/nowPlaying.js';
import { createPomodoroSync } from '../src/integrations/spotify/sync.js';
import { DEFAULT_SETTINGS } from '../src/integrations/spotify/settings.js';

let passed = 0;
const check = async (name, fn) => {
  await fn();
  passed += 1;
  console.log(`✔ ${name}`);
};

const TRACK = {
  is_playing: true,
  progress_ms: 60_000,
  currently_playing_type: 'track',
  item: {
    type: 'track',
    name: 'Weightless',
    duration_ms: 240_000,
    artists: [{ name: 'Marconi Union' }, { name: 'Otro' }],
    album: { name: 'Album', images: [{ url: 'big', width: 640 }, { url: 'mid', width: 300 }, { url: 'small', width: 64 }] },
    external_urls: { spotify: 'https://open.spotify.com/track/x' },
  },
};

// --- normalización ---
await check('normalizeNowPlaying: canción con artistas, imagen pequeña nítida y enlace', async () => {
  const np = normalizeNowPlaying(TRACK, 1000);
  assert.deepEqual(np, {
    kind: 'track',
    title: 'Weightless',
    subtitle: 'Marconi Union, Otro',
    imageUrl: 'small',
    url: 'https://open.spotify.com/track/x',
    durationMs: 240_000,
    progressMs: 60_000,
    isPlaying: true,
    fetchedAt: 1000,
  });
});

await check('normalizeNowPlaying: episodio de podcast (imagen del show como respaldo)', async () => {
  const np = normalizeNowPlaying({ is_playing: false, progress_ms: 5, currently_playing_type: 'episode', item: { type: 'episode', name: 'Ep 1', duration_ms: 10, show: { name: 'Show', images: [{ url: 'show', width: 300 }] } } }, 0);
  assert.equal(np.kind, 'episode');
  assert.equal(np.subtitle, 'Show');
  assert.equal(np.imageUrl, 'show');
  assert.equal(np.isPlaying, false);
});

await check('normalizeNowPlaying: anuncio, 204 (null), sin item o basura → modelo seguro', async () => {
  assert.equal(normalizeNowPlaying({ is_playing: true, currently_playing_type: 'ad', item: null }, 0).kind, 'ad');
  assert.equal(normalizeNowPlaying(null, 0), null);
  assert.equal(normalizeNowPlaying({ is_playing: true, item: null }, 0), null);
  assert.equal(normalizeNowPlaying('x', 0), null);
  const weird = normalizeNowPlaying({ is_playing: true, item: { artists: 'no-array', album: { images: 'x' } } }, 0);
  assert.equal(weird.title, 'Canción');
  assert.equal(weird.imageUrl, null);
});

// --- siguiente sondeo ---
await check('nextPollDelay: lo que falta + margen, entre 3 s y 30 s; pausa/nada/anuncio → 30 s', async () => {
  const at = (progress, duration = 240_000, isPlaying = true, kind = 'track') => ({ kind, progressMs: progress, durationMs: duration, isPlaying });
  assert.equal(nextPollDelay(at(230_000)), 11_500, 'quedan 10 s');
  assert.equal(nextPollDelay(at(239_900)), MIN_POLL_MS, 'mínimo 3 s');
  assert.equal(nextPollDelay(at(10_000)), IDLE_POLL_MS, 'tope 30 s para recoger saltos manuales');
  assert.equal(nextPollDelay(at(10_000, 240_000, false)), IDLE_POLL_MS);
  assert.equal(nextPollDelay(at(0, 0, true, 'ad')), IDLE_POLL_MS);
  assert.equal(nextPollDelay(null), IDLE_POLL_MS);
});

await check('estimateProgressMs: avanza solo si suena y no pasa de la duración', async () => {
  const np = { progressMs: 1000, durationMs: 5000, isPlaying: true, fetchedAt: 100 };
  assert.equal(estimateProgressMs(np, 1100), 2000);
  assert.equal(estimateProgressMs(np, 99_999), 5000);
  assert.equal(estimateProgressMs({ ...np, isPlaying: false }, 99_999), 1000);
  assert.equal(estimateProgressMs(null, 0), 0);
});

// --- sondeo ---
function fakeTimers() {
  let seq = 0;
  const timers = new Map();
  return {
    setTimer: (fn, ms) => {
      const id = ++seq;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
    pending: () => [...timers.values()].map((t) => t.ms),
    async fireNext() {
      const [id, t] = [...timers.entries()][0] || [];
      if (!t) throw new Error('no hay temporizadores pendientes');
      timers.delete(id);
      await t.fn();
    },
  };
}

function pollerWith(responses, { now = () => 0, rateLimitedUntil = () => 0 } = {}) {
  const timers = fakeTimers();
  const updates = [];
  const queue = [...responses];
  let calls = 0;
  const poller = createNowPlayingPoller({
    client: {
      getCurrentlyPlaying: async () => {
        calls += 1;
        const next = queue.shift();
        if (next instanceof Error) throw next;
        return next;
      },
      rateLimitedUntil,
    },
    now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    onUpdate: (np) => updates.push(np),
  });
  return { poller, timers, updates, calls: () => calls };
}

await check('poller: no consulta nada hasta start(); start() consulta enseguida y reprograma según la canción', async () => {
  const ctx = pollerWith([{ ok: true, data: { ...TRACK, progress_ms: 230_000 } }]);
  assert.deepEqual(ctx.timers.pending(), []);
  ctx.poller.start();
  assert.deepEqual(ctx.timers.pending(), [0]);
  await ctx.timers.fireNext();
  assert.equal(ctx.updates[0].title, 'Weightless');
  assert.deepEqual(ctx.timers.pending(), [11_500]);
});

await check('poller: stop() (Zen cerrado o pestaña oculta) cancela el temporizador y descarta respuestas en vuelo', async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const timers = fakeTimers();
  const updates = [];
  const poller = createNowPlayingPoller({
    client: { getCurrentlyPlaying: async () => { await gate; return { ok: true, data: TRACK }; } },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    onUpdate: (np) => updates.push(np),
  });
  poller.start();
  const inFlight = timers.fireNext();
  poller.stop();
  release();
  await inFlight;
  assert.deepEqual(updates, []);
  assert.deepEqual(timers.pending(), []);
  assert.equal(poller.isRunning(), false);
});

await check('poller: 204 (nada sonando) → null y siguiente consulta en 30 s', async () => {
  const ctx = pollerWith([{ ok: true, data: null }]);
  ctx.poller.start();
  await ctx.timers.fireNext();
  assert.deepEqual(ctx.updates, [null]);
  assert.deepEqual(ctx.timers.pending(), [IDLE_POLL_MS]);
});

await check('poller: 429 espera a que termine el bloqueo del cliente (mínimo 5 s) sin borrar lo mostrado', async () => {
  const ctx = pollerWith([{ ok: false, reason: 'rate_limited' }], { now: () => 1000, rateLimitedUntil: () => 21_000 });
  ctx.poller.start();
  await ctx.timers.fireNext();
  assert.deepEqual(ctx.updates, []);
  assert.deepEqual(ctx.timers.pending(), [20_500]);
  const short = pollerWith([{ ok: false, reason: 'rate_limited' }], { now: () => 1000, rateLimitedUntil: () => 1200 });
  short.poller.start();
  await short.timers.fireNext();
  assert.deepEqual(short.timers.pending(), [RATE_LIMIT_MIN_MS]);
});

await check('poller: error de red o excepción → conserva lo mostrado y reintenta en 30 s', async () => {
  const ctx = pollerWith([{ ok: false, reason: 'network' }, new Error('boom')]);
  ctx.poller.start();
  await ctx.timers.fireNext();
  await ctx.timers.fireNext();
  assert.deepEqual(ctx.updates, []);
  assert.deepEqual(ctx.timers.pending(), [IDLE_POLL_MS]);
});

await check('poller: sin sesión (no_token/unauthorized) → oculta el widget y se detiene', async () => {
  const ctx = pollerWith([{ ok: false, reason: 'unauthorized' }]);
  ctx.poller.start();
  await ctx.timers.fireNext();
  assert.deepEqual(ctx.updates, [null]);
  assert.deepEqual(ctx.timers.pending(), []);
  assert.equal(ctx.poller.isRunning(), false);
});

await check('poller: refreshSoon() adelanta la consulta (sin duplicar temporizadores) y no hace nada si está parado', async () => {
  const ctx = pollerWith([{ ok: true, data: { ...TRACK, progress_ms: 0 } }]);
  ctx.poller.refreshSoon(1000);
  assert.deepEqual(ctx.timers.pending(), []);
  ctx.poller.start();
  await ctx.timers.fireNext();
  assert.deepEqual(ctx.timers.pending(), [IDLE_POLL_MS]);
  ctx.poller.refreshSoon(1000);
  assert.deepEqual(ctx.timers.pending(), [1000]);
});

await check('poller: un onUpdate que lanza no rompe el sondeo', async () => {
  const timers = fakeTimers();
  const poller = createNowPlayingPoller({
    client: { getCurrentlyPlaying: async () => ({ ok: true, data: TRACK }) },
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    onUpdate: () => { throw new Error('render roto'); },
  });
  poller.start();
  await timers.fireNext();
  assert.equal(timers.pending().length, 1);
});

await check('sync: un play/pause correcto avisa al widget (lastCommandAt) y uno fallido no', async () => {
  const marks = [];
  let ok = true;
  const sync = createPomodoroSync({
    client: {
      getPlaybackState: async () => ({ ok: true, data: { is_playing: true, device: { id: 'pc' } } }),
      pause: async () => (ok ? { ok: true, reason: 'ok' } : { ok: false, reason: 'http_500' }),
    },
    getSettings: () => ({ ...DEFAULT_SETTINGS, playlistUri: 'spotify:playlist:37i9dQZF1DX8NTLI2TtZa6' }),
    setControl: () => {},
    now: () => 42,
    onCommandDone: (at) => marks.push(at),
  });
  await sync.dispatch('pause');
  ok = false;
  await sync.dispatch('pause');
  assert.deepEqual(marks, [42]);
});

console.log(`\n${passed} comprobaciones de Spotify (Fase 3) superadas.`);
