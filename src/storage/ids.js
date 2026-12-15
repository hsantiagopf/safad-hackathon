const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Garantiza ids de texto únicos SIN descartar elementos: IndexedDB guarda por id, así que un id ausente o repetido
 * (datos antiguos, respaldos editados) perdería registros en silencio. Los elementos que ya están bien conservan la
 * misma referencia. Solo se omite lo que no es un objeto (no hay nada que guardar).
 */
export function ensureIds(list, prefix) {
  const seen = new Set();
  const out = [];
  (Array.isArray(list) ? list : []).forEach((item, index) => {
    if (!isObject(item)) return;
    const own = item.id === undefined || item.id === null || item.id === '' ? prefix + '-sin-id-' + index : String(item.id);
    let id = own;
    for (let n = 2; seen.has(id); n += 1) id = own + '-' + n;
    seen.add(id);
    out.push(id === item.id ? item : { ...item, id });
  });
  return out;
}

const sameItems = (a, b) => Array.isArray(a) && a.length === b.length && a.every((x, i) => x === b[i]);

/** Aplica ensureIds a las tres listas del estado de recompensas. Devuelve el mismo objeto si no hubo cambios. */
export function withRewardIds(rewards) {
  if (!isObject(rewards)) return rewards;
  let next = rewards;
  for (const [field, prefix] of [
    ['sessionHistory', 'ses'],
    ['claimedRewardsHistory', 'claim'],
    ['customRewardsCatalog', 'custom-rew'],
  ]) {
    if (rewards[field] === undefined) continue;
    const fixed = ensureIds(rewards[field], prefix);
    if (!sameItems(rewards[field], fixed)) next = { ...next, [field]: fixed };
  }
  return next;
}
