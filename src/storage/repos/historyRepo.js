import { STORES } from '../schema.js';
import { countsAsBlock, getTodayDateKey } from '../../utils/pomodoro.js';
import { snapshot, stripFields } from './util.js';

const FOCUS = STORES.FOCUS_SESSIONS;
const CLAIMS = STORES.REWARD_CLAIMS;
const DAILY = STORES.DAILY_STATS;

export const toTimestampMs = (iso) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
};

/** Sesión de enfoque -> registro indexable: añade `ts` (ms, para el índice) y `dayKey` (día LOCAL YYYY-MM-DD). */
export function buildSessionRecord(entry) {
  if (!entry || typeof entry.id !== 'string' || entry.id === '') {
    throw new TypeError('focusSessions: la sesión necesita un id de texto');
  }
  const ts = toTimestampMs(entry.timestamp);
  return { ...snapshot(entry), ts, dayKey: getTodayDateKey(new Date(ts)) };
}
export const sessionFromRecord = (record) => stripFields(record, ['ts', 'dayKey']);

/** Canje de premio -> registro indexable: añade `claimedTs` (ms). */
export function buildClaimRecord(entry) {
  if (!entry || typeof entry.id !== 'string' || entry.id === '') {
    throw new TypeError('rewardClaims: el canje necesita un id de texto');
  }
  return { ...snapshot(entry), claimedTs: toTimestampMs(entry.claimedAt) };
}
export const claimFromRecord = (record) => stripFields(record, ['claimedTs']);

/** Rollup diario: suma una sesión al acumulado de su día. Pura. */
export function applySessionToDailyStats(prev, record) {
  const base = prev || { day: record.dayKey, minutes: 0, blocks: 0, maxCombo: 0, xp: 0, coins: 0 };
  return {
    ...base,
    day: record.dayKey,
    minutes: base.minutes + (Number(record.minutes) || 0),
    blocks: base.blocks + (countsAsBlock(record) ? 1 : 0),
    maxCombo: countsAsBlock(record) ? Math.max(base.maxCombo, Number(record.combo) || 0) : base.maxCombo,
    xp: base.xp + (Number(record.xpEarned) || 0),
    coins: base.coins + (Number(record.coinsEarned) || 0),
  };
}

/**
 * Añade sesiones dentro de una transacción abierta (idempotente por id) y actualiza el rollup diario con UNA
 * lectura/escritura por día. Devuelve los ids realmente añadidos. Append-only: nunca borra.
 */
export async function appendSessionsInTx(tx, entries, nowIso) {
  const seen = new Set();
  const fresh = [];
  for (const entry of entries) {
    const record = buildSessionRecord(entry);
    if (seen.has(record.id)) continue;
    seen.add(record.id);
    if (await tx.get(FOCUS, record.id)) continue;
    fresh.push(record);
  }
  const byDay = new Map();
  for (const record of fresh) {
    tx.put(FOCUS, record);
    const list = byDay.get(record.dayKey);
    if (list) list.push(record);
    else byDay.set(record.dayKey, [record]);
  }
  for (const [day, records] of byDay) {
    let stats = await tx.get(DAILY, day);
    for (const record of records) stats = applySessionToDailyStats(stats, record);
    tx.put(DAILY, { ...stats, updatedAt: nowIso });
  }
  return fresh.map((r) => r.id);
}

export async function appendClaimsInTx(tx, entries) {
  const seen = new Set();
  const added = [];
  for (const entry of entries) {
    const record = buildClaimRecord(entry);
    if (seen.has(record.id)) continue;
    seen.add(record.id);
    if (await tx.get(CLAIMS, record.id)) continue;
    tx.put(CLAIMS, record);
    added.push(record.id);
  }
  return added;
}

const rangeOf = (from, to) => {
  const range = {};
  if (from !== undefined) range.gte = from;
  if (to !== undefined) range.lte = to;
  return Object.keys(range).length ? range : undefined;
};
const listOrAll = (ids) => (ids.length > 100 ? '*' : ids);

/**
 * Histórico append-only de sesiones y canjes, con consultas por índice y paginación por cursor.
 * Las altas son comandos críticos (clase A): una transacción estricta, y el aviso a otras pestañas va DESPUÉS.
 */
export function createHistoryRepo({ ctx }) {
  const run = (stores, fn, options) => ctx.backend().transaction(stores, fn, options);

  async function appendSessions(entries) {
    if (!entries.length) return [];
    const ids = await run([FOCUS, DAILY], (tx) => appendSessionsInTx(tx, entries, ctx.nowIso()), { durability: 'strict' });
    if (ids.length) ctx.publish({ [FOCUS]: listOrAll(ids), [DAILY]: '*' });
    return ids;
  }

  async function appendClaims(entries) {
    if (!entries.length) return [];
    const ids = await run([CLAIMS], (tx) => appendClaimsInTx(tx, entries), { durability: 'strict' });
    if (ids.length) ctx.publish({ [CLAIMS]: listOrAll(ids) });
    return ids;
  }

  async function recentSessions(n = 30) {
    const rows = await ctx.backend().query(FOCUS, { index: 'byTs', direction: 'prev', limit: n });
    return rows.map(sessionFromRecord);
  }

  /** Página descendente (más recientes primero). `before` es el `next` de la página anterior. */
  async function sessionsPage({ before = null, limit = 50 } = {}) {
    const range = before ? { lt: [before.ts, before.id] } : undefined;
    const rows = await ctx.backend().query(FOCUS, { index: 'byTs', direction: 'prev', range, limit: limit + 1 });
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map(sessionFromRecord),
      next: rows.length > limit && last ? { ts: last.ts, id: last.id } : null,
    };
  }

  async function sessionsByDayRange(fromDay, toDay) {
    const rows = await ctx.backend().query(FOCUS, { index: 'byDay', range: rangeOf(fromDay, toDay) });
    rows.sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return rows.map(sessionFromRecord);
  }

  async function recentClaims(n = 20) {
    const rows = await ctx.backend().query(CLAIMS, { index: 'byClaimedAt', direction: 'prev', limit: n });
    return rows.map(claimFromRecord);
  }

  /** Último canje de un tipo de premio (para tiempos de espera exactos aunque el histórico sea largo). */
  async function lastClaimOfTier(tier) {
    const rows = await ctx.backend().query(CLAIMS, {
      index: 'byTierAt',
      range: { gte: [tier, -Infinity], lte: [tier, Infinity] },
      direction: 'prev',
      limit: 1,
    });
    return rows[0] ? claimFromRecord(rows[0]) : null;
  }

  return {
    appendSession: async (entry) => (await appendSessions([entry])).length > 0,
    appendSessions,
    appendClaim: async (entry) => (await appendClaims([entry])).length > 0,
    appendClaims,
    recentSessions,
    sessionsPage,
    sessionsByDayRange,
    countSessions: async () => ctx.backend().count(FOCUS),
    recentClaims,
    lastClaimOfTier,
    dailyStats: async ({ from, to } = {}) => ctx.backend().query(DAILY, { range: rangeOf(from, to) }),
  };
}
