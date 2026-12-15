/**
 * Forma persistida de las recompensas.
 *
 * En memoria (React) el estado de recompensas es un único objeto que incluye tres listas que crecen con el
 * tiempo. En IndexedDB se parte en:
 *   - kv.rewards            -> el agregado SIN esas listas (pequeño y de tamaño constante)
 *   - focusSessions         -> sessionHistory (histórico append-only, sin límite de 30)
 *   - rewardClaims          -> claimedRewardsHistory (histórico append-only, sin límite de 20)
 *   - rewardCatalog         -> customRewardsCatalog (entidades por id, con campo `order`)
 *
 * IMPORTANTE (firma anti-trampas): computePomodoroSignature solo hashea campos escalares y las listas
 * ordenadas de artefactos/logros; NO incluye ninguna de las tres listas separadas. Separarlas y recomponerlas
 * no cambia la entrada de la firma. Estas funciones nunca tocan los campos firmados.
 */
export const SPLIT_FIELDS = Object.freeze(['sessionHistory', 'claimedRewardsHistory', 'customRewardsCatalog']);

export function toPersistedRewards(full) {
  const persisted = { ...(full || {}) };
  for (const field of SPLIT_FIELDS) delete persisted[field];
  return persisted;
}

export function fromPersistedRewards(persisted, { sessionHistory = [], claimedRewardsHistory = [], customRewardsCatalog = [] } = {}) {
  return { ...(persisted || {}), sessionHistory, claimedRewardsHistory, customRewardsCatalog };
}
