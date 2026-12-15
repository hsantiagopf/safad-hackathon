import { STORES, KV_KEYS } from '../schema.js';
import { toPersistedRewards, fromPersistedRewards } from '../rewardsShape.js';
import { applyOpsInTx, summarizeOps, mergeSummaries } from '../backends/common.js';
import { appendSessionsInTx, appendClaimsInTx, sessionFromRecord, claimFromRecord } from './historyRepo.js';
import { snapshot, stripFields } from './util.js';

const KV = STORES.KV;
const CATALOG = STORES.REWARD_CATALOG;
const FOCUS = STORES.FOCUS_SESSIONS;
const CLAIMS = STORES.REWARD_CLAIMS;
const DAILY = STORES.DAILY_STATS;
const REWARD_STORES = [KV, CATALOG, FOCUS, CLAIMS, DAILY];

/** Ventana en memoria del histórico (lo que la UI muestra): el almacenamiento guarda todo, sin límite. */
export const SESSION_WINDOW = 30;
export const CLAIM_WINDOW = 20;

export class ConflictError extends Error {
  constructor(expected, actual) {
    super('Conflicto de revisión en rewards: se esperaba rev ' + expected + ' y hay ' + actual);
    this.name = 'ConflictError';
    this.expected = expected;
    this.actual = actual;
  }
}

/**
 * Lee, dentro de una transacción, el estado de recompensas COMPLETO tal como lo ve la UI: el agregado de kv
 * más la ventana reciente de sesiones y canjes y el catálogo ordenado. Solo lecturas.
 */
export async function readComposedRewards(tx) {
  const [record, sessionRows, claimRows, catalogRows] = await Promise.all([
    tx.get(KV, KV_KEYS.REWARDS),
    tx.query(FOCUS, { index: 'byTs', direction: 'prev', limit: SESSION_WINDOW }),
    tx.query(CLAIMS, { index: 'byClaimedAt', direction: 'prev', limit: CLAIM_WINDOW }),
    tx.getAll(CATALOG),
  ]);
  const catalogRecords = [...catalogRows].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const parts = {
    sessionHistory: sessionRows.map(sessionFromRecord),
    claimedRewardsHistory: claimRows.map(claimFromRecord),
    customRewardsCatalog: catalogRecords.map((r) => stripFields(r, ['order'])),
  };
  return {
    exists: Boolean(record),
    rev: record?.rev ?? 0,
    full: record ? fromPersistedRewards(record.value, parts) : null,
    parts,
    catalogRecords,
  };
}

/** Sincroniza el catálogo (entidades por id con `order`) con la lista nueva. Devuelve si hubo cambios. */
export function syncCatalogInTx(tx, existingRecords, nextCatalog) {
  const existing = new Map(existingRecords.map((r) => [r.id, r]));
  const seen = new Set();
  let changed = false;
  nextCatalog.forEach((item, order) => {
    if (!item || typeof item.id !== 'string' || item.id === '') {
      throw new TypeError('rewardCatalog: cada premio necesita un id de texto');
    }
    seen.add(item.id);
    const record = { ...snapshot(item), order };
    const prev = existing.get(item.id);
    if (!prev || JSON.stringify(prev) !== JSON.stringify(record)) {
      tx.put(CATALOG, record);
      changed = true;
    }
  });
  for (const id of existing.keys()) {
    if (!seen.has(id)) {
      tx.delete(CATALOG, id);
      changed = true;
    }
  }
  return changed;
}

const assertSyncState = (next) => {
  if (next && typeof next.then === 'function') {
    throw new TypeError(
      'El updater de recompensas debe ser síncrono: esperar promesas dentro de la transacción la dejaría inactiva'
    );
  }
  if (!next || typeof next !== 'object') {
    throw new TypeError('El updater de recompensas debe devolver el nuevo estado de recompensas');
  }
};

/**
 * Repositorio de recompensas (comandos críticos, clase A: una transacción estricta que abarca el agregado,
 * el catálogo y los históricos).
 *
 * `update(updater)` es un lectura-modificación-escritura ATÓMICO sobre el estado más fresco del disco: IndexedDB
 * serializa las transacciones de escritura entre pestañas, así que dos pestañas no pueden pisarse. `updater`
 * es la misma función pura `prev => next` de siempre y debe ser SÍNCRONA (regla: nada ajeno a IDB dentro de la
 * transacción). Las listas del histórico son append-only: lo que el updater añada a `sessionHistory` o
 * `claimedRewardsHistory` se agrega a su store; quitar entradas de la ventana no borra nada (para eso, `replace`).
 */
export function createRewardsRepo({ ctx, getInitialRewards }) {
  const run = (stores, fn, options) => ctx.backend().transaction(stores, fn, options);

  async function get() {
    return run(
      REWARD_STORES,
      async (tx) => {
        const cur = await readComposedRewards(tx);
        return { rewards: cur.full, rev: cur.rev };
      },
      { mode: 'readonly' }
    );
  }

  async function update(updater, options = {}) {
    if (typeof updater !== 'function') throw new TypeError('rewards.update requiere una función updater(prev)');
    const { expectedRev, extraOps = [], extraStores = [], appendSessions = [], appendClaims = [] } = options;
    const stores = [...new Set([...REWARD_STORES, ...extraStores])];

    const outcome = await run(
      stores,
      async (tx) => {
        const cur = await readComposedRewards(tx);
        if (expectedRev !== undefined && cur.rev !== expectedRev) throw new ConflictError(expectedRev, cur.rev);

        const prevFull = cur.full ?? getInitialRewards();
        // Consultar todo el histórico dentro de la misma transacción, incluso fuera de la ventana de 30.
        const known=new Set();
        for(const id of options.sessionIds||[])if(await tx.get(FOCUS,id))known.add(id);
        const nextFull = updater(prevFull,known);
        assertSyncState(nextFull);

        const nowIso = ctx.nowIso();
        const nextRev = cur.rev + 1;
        tx.put(KV, {
          key: KV_KEYS.REWARDS,
          value: snapshot(toPersistedRewards(nextFull)),
          rev: nextRev,
          updatedAt: nowIso,
        });
        const catalogChanged = syncCatalogInTx(
          tx,
          cur.catalogRecords,
          Array.isArray(nextFull.customRewardsCatalog) ? nextFull.customRewardsCatalog : []
        );

        // Entradas nuevas en las ventanas = histórico a añadir (idempotente por id)
        const knownSessions = new Set(cur.parts.sessionHistory.map((s) => s.id));
        const knownClaims = new Set(cur.parts.claimedRewardsHistory.map((c) => c.id));
        const newSessions = (nextFull.sessionHistory || []).filter((s) => s && !knownSessions.has(s.id));
        const newClaims = (nextFull.claimedRewardsHistory || []).filter((c) => c && !knownClaims.has(c.id));
        const sessionIds = await appendSessionsInTx(tx, [...newSessions, ...appendSessions], nowIso);
        const claimIds = await appendClaimsInTx(tx, [...newClaims, ...appendClaims]);
        await applyOpsInTx(tx, extraOps, nowIso);

        const summary = mergeSummaries(
          { [KV]: [KV_KEYS.REWARDS] },
          catalogChanged ? { [CATALOG]: '*' } : {},
          sessionIds.length ? { [FOCUS]: sessionIds.length > 100 ? '*' : sessionIds, [DAILY]: '*' } : {},
          claimIds.length ? { [CLAIMS]: claimIds.length > 100 ? '*' : claimIds } : {},
          summarizeOps(extraOps)
        );
        return { rewards: nextFull, rev: nextRev, summary };
      },
      { durability: 'strict' }
    );

    ctx.publish(outcome.summary); // el aviso a otras pestañas va DESPUÉS de confirmar
    return { rewards: outcome.rewards, rev: outcome.rev };
  }

  /**
   * Reemplazo destructivo del dominio de recompensas (restaurar un respaldo, reiniciar el progreso): vacía los
   * históricos y el catálogo y escribe el estado dado. Una sola transacción: o entra todo o no entra nada.
   */
  async function replace(nextFull, { sessions, claims, extraOps = [], extraStores = [] } = {}) {
    assertSyncState(nextFull);
    const stores = [...new Set([...REWARD_STORES, ...extraStores])];
    const outcome = await run(
      stores,
      async (tx) => {
        const current = await tx.get(KV, KV_KEYS.REWARDS);
        const nowIso = ctx.nowIso();
        const nextRev = (current?.rev ?? 0) + 1;
        tx.clear(FOCUS);
        tx.clear(CLAIMS);
        tx.clear(DAILY);
        tx.clear(CATALOG);
        tx.put(KV, { key: KV_KEYS.REWARDS, value: snapshot(toPersistedRewards(nextFull)), rev: nextRev, updatedAt: nowIso });
        syncCatalogInTx(tx, [], Array.isArray(nextFull.customRewardsCatalog) ? nextFull.customRewardsCatalog : []);
        await appendSessionsInTx(tx, sessions ?? nextFull.sessionHistory ?? [], nowIso);
        await appendClaimsInTx(tx, claims ?? nextFull.claimedRewardsHistory ?? []);
        await applyOpsInTx(tx, extraOps, nowIso);
        return { rewards: nextFull, rev: nextRev };
      },
      { durability: 'strict' }
    );
    ctx.publish({ [KV]: [KV_KEYS.REWARDS], [CATALOG]: '*', [FOCUS]: '*', [CLAIMS]: '*', [DAILY]: '*' });
    return outcome;
  }

  return { get, update, replace };
}
