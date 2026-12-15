import { BACKUP_V2_KEY } from '../../domain/persistence.js';
import { STORES, KV_KEYS } from '../schema.js';
import { LEGACY_STUDY_KEYS } from './fromLocalStorage.js';

export const RETIRE_AFTER_DAYS = 30;

/**
 * Borra las copias que quedaron en localStorage tras migrar. Solo si se cumple TODO:
 *  - se migró desde localStorage hace al menos 30 días y ninguna clave venía dañada;
 *  - desde entonces hubo al menos un respaldo correcto (descarga o archivo vinculado);
 *  - el punto de restauración «antes de migrar», con los textos literales, sigue ahí.
 * Las copias de datos dañados (`...__corrupt`) no se tocan.
 */
export async function retireLegacyKeys({ store, storage, now = Date.now() }) {
  const meta = await store.settings.get(KV_KEYS.META);
  const migration = meta?.migration;
  if (!migration || migration.from !== 'localStorage' || meta.legacyRetiredAt || migration.corrupt?.length) return false;
  const migratedAt = Date.parse(migration.at);
  if (!(now - migratedAt >= RETIRE_AFTER_DAYS * 86_400_000)) return false;
  const status = await store.settings.get(KV_KEYS.BACKUP_STATUS);
  if (!(Date.parse(status?.lastBackupAt) > migratedAt)) return false;
  if (!(await store._internals.backend.get(STORES.CHECKPOINTS, 'pre-migration'))) return false;

  for (const key of [...LEGACY_STUDY_KEYS, BACKUP_V2_KEY]) storage.removeItem(key);
  await store.settings.setNow(KV_KEYS.META, { ...meta, legacyRetiredAt: new Date(now).toISOString() });
  return true;
}
