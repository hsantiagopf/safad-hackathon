/** Reglas (puras) del estado del respaldo: indicador, recordatorio y riesgo de desalojo. */
const DAY = 86_400_000;
export const STALE_DAYS = 7;
export const NUDGE_BLOCKS = 10;
export const EVICTION_DAYS = 14;

const age = (iso, now) => (iso ? now - Date.parse(iso) : 0);

const PROBLEMS = {
  error: 'No se pudo escribir el archivo de respaldo',
  missing: 'No se encuentra el archivo de respaldo',
  denied: 'El navegador no permite escribir en el archivo vinculado',
  conflict: 'El archivo vinculado lo cambió otro origen: no se sobrescribe',
  empty: 'El archivo tiene datos y aquí no hay nada: no se sobrescribe',
};

/** { level: 'green' | 'amber' | 'red' | 'neutral', label } */
export function backupHealth({ status = {}, link = {}, usage, quota, writeFailing = false, hasData = true, now = Date.now() }) {
  if (writeFailing) return { level: 'red', label: 'Algunos cambios no se están guardando' };
  if (PROBLEMS[link.problem]) return { level: 'red', label: PROBLEMS[link.problem] };
  if (quota > 0 && usage / quota > 0.9) return { level: 'red', label: 'Queda poco espacio en el navegador' };
  if (link.problem === 'paused') return { level: 'amber', label: 'Respaldo en disco en pausa' };
  if (link.linked) return { level: 'green', label: 'Respaldo automático en ' + link.name };
  if (!hasData) return { level: 'neutral', label: 'Todavía no hay nada que respaldar' };
  if (!status.dirtySince) {
    return status.lastBackupAt
      ? { level: 'green', label: 'Respaldo al día' }
      : { level: 'neutral', label: 'Sin respaldo todavía' };
  }
  const stale = age(status.lastBackupAt ?? status.dirtySince, now) > STALE_DAYS * DAY;
  if (!status.lastBackupAt) {
    return { level: stale ? 'amber' : 'neutral', label: 'Sin respaldo todavía' };
  }
  return stale
    ? { level: 'amber', label: 'Hace más de ' + STALE_DAYS + ' días del último respaldo' }
    : { level: 'green', label: 'Respaldo reciente' };
}

/** Texto del recordatorio, o null. Como mucho uno al día; `busy` = bloque en marcha o pantalla de enfoque. */
export function nudgeMessage({ status = {}, link = {}, totalBlocks = 0, busy = false, hasData = true, now = Date.now() }) {
  if (busy || !hasData || !status.dirtySince) return null;
  if (link.linked && !link.problem) return null; // se respalda solo
  if (status.lastNudgeAt && age(status.lastNudgeAt, now) < DAY) return null;
  const blocks = totalBlocks - (status.blocksAtBackup ?? 0);
  if (blocks >= NUDGE_BLOCKS) {
    return 'Llevas ' + blocks + ' bloques ' + (status.lastBackupAt ? 'desde tu último respaldo.' : 'sin ningún respaldo.');
  }
  if (age(status.lastBackupAt ?? status.dirtySince, now) >= STALE_DAYS * DAY) {
    return 'Hace más de una semana que no guardas un respaldo.';
  }
  return null;
}

const isSafari = (userAgent = '') => /^((?!chrome|chromium|crios|fxios|edg|android).)*safari/i.test(userAgent);

/** Safari borra los datos de sitios sin usar: avisar solo si no es persistente y lo pendiente lleva mucho. */
export function evictionRisk({ userAgent, persisted, status = {}, hasData = true, now = Date.now() }) {
  if (persisted !== false || !hasData || !isSafari(userAgent) || !status.dirtySince) return false;
  return age(status.lastBackupAt ?? status.dirtySince, now) > EVICTION_DAYS * DAY;
}
