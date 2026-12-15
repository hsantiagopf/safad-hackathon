import { openDB } from 'idb';
import { DB_NAME, DB_VERSION, upgradeSchema } from './schema.js';

/**
 * Abre la base IndexedDB de Safad con el esquema actual.
 *
 * `onVersionChange({ close })` se invoca cuando OTRA pestaña (un deploy nuevo) quiere subir la versión y esta
 * conexión la bloquea. Quien lo recibe debe vaciar su cola de escritura y llamar a `close()` para no bloquear la
 * actualización. Sin manejador, la conexión se cierra de inmediato.
 */
export async function openStudyDb({
  name = DB_NAME,
  version = DB_VERSION,
  onVersionChange,
  onBlocked,
  onTerminated,
} = {}) {
  let db;
  db = await openDB(name, version, {
    upgrade(database, oldVersion, _newVersion, transaction) {
      upgradeSchema(database, oldVersion, transaction);
    },
    blocked() {
      onBlocked?.();
    },
    blocking() {
      const close = () => {
        try {
          db.close();
        } catch {
          /* ya cerrada */
        }
      };
      if (onVersionChange) onVersionChange({ close });
      else close();
    },
    terminated() {
      onTerminated?.();
    },
  });
  return db;
}
