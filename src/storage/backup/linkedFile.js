/**
 * Respaldo en un archivo del usuario (File System Access API, Chromium de escritorio).
 *  - OJO: `showSaveFilePicker` VACÍA el archivo existente antes de devolverlo (especificación y Chromium), así que
 *    solo sirve para crear uno nuevo. Un respaldo que ya existe se elige con `showOpenFilePicker`, que no lo toca.
 *  - Antes de la primera escritura se inspecciona el archivo elegido: jamás se pisa sin confirmación uno con datos
 *    que aquí no están, ni uno ajeno, ilegible o de otro navegador.
 *  - La marca de «respaldo al día» se escribe solo DESPUÉS de que `writable.close()` termine.
 */
import { STORES } from '../schema.js';
import { readBackupHeader, looksLikeSafadBackup, isEmptySummary } from './core.js';
import { BACKUP_LOCK } from './service.js';

const KEY = 'linkedBackup';

// Chromium lanza TypeError con extensiones de dos puntos en `accept`: solo `.gz`
export const PICKER_OPTIONS = Object.freeze({
  suggestedName: 'safad-respaldo.safad.gz',
  id: 'safad-backup',
  startIn: 'documents',
  types: [{ description: 'Respaldo Safad', accept: { 'application/gzip': ['.gz'] } }],
});

export const OPEN_OPTIONS = Object.freeze({
  id: 'safad-backup',
  startIn: 'documents',
  multiple: false,
  types: PICKER_OPTIONS.types,
});

export const isLinkSupported = (win = globalThis.window) =>
  typeof win?.showSaveFilePicker === 'function' &&
  typeof win?.showOpenFilePicker === 'function' &&
  win.isSecureContext !== false;

/** Qué hay en el archivo elegido, ANTES de escribir en él. */
export async function inspectHandle(handle, service) {
  const file = await handle.getFile();
  if (!file.size) return { state: 'empty' };
  if (!(await looksLikeSafadBackup(file))) return { state: 'foreign', size: file.size };
  try {
    const importable = await service.read(file);
    return { state: 'safad', summary: importable.summary, importable };
  } catch (error) {
    return { state: 'unreadable', size: file.size, error: error.message };
  }
}

/** ¿Hay que preguntar antes de escribir encima? `local` es el resumen de los datos actuales. */
export function needsConfirmation(inspection, local, originId) {
  if (inspection.state === 'empty') return false;
  if (inspection.state !== 'safad') return true;
  const file = inspection.summary;
  if (file.originId && file.originId !== originId) return true;
  if (isEmptySummary(file)) return false;
  if (isEmptySummary(local)) return true;
  return ['totalBlocks', 'sessions', 'exams', 'subjects', 'profiles', 'claims'].some((k) => (local[k] ?? 0) < (file[k] ?? 0));
}

const backendHandles = (store) => ({
  get: () => store._internals.backend.get(STORES.HANDLES, KEY),
  put: (record) => store._internals.backend.commit([{ kind: 'put', store: STORES.HANDLES, value: record }]),
  delete: () => store._internals.backend.commit([{ kind: 'delete', store: STORES.HANDLES, key: KEY }]),
});

const problemOf = (error) =>
  error?.name === 'NotFoundError' ? 'missing' : error?.name === 'NotAllowedError' ? 'paused' : 'error';

export function createLinkedFile({ store, service, win = globalThis.window, handles = backendHandles(store) }) {
  let state = { supported: isLinkSupported(win), linked: false, name: '', problem: null, message: '' };
  const listeners = new Set();
  const set = (patch) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(state);
    return state;
  };

  const permissionOf = async (handle, mode = 'readwrite') => (await handle.queryPermission?.({ mode })) ?? 'granted';
  // 'prompt' se reanuda con un clic; 'denied' obliga a volver a vincular
  const permissionProblem = (state) => (state === 'granted' ? null : state === 'denied' ? 'denied' : 'paused');

  /** El registro se lee SIEMPRE de la base: otra pestaña puede haber desvinculado. */
  async function current() {
    const record = await handles.get();
    set({ linked: Boolean(record), name: record?.name ?? '', ...(record ? {} : { problem: null, message: '' }) });
    return record;
  }

  async function load() {
    const record = await current();
    if (record) set({ problem: permissionProblem(await permissionOf(record.handle)) });
    return state;
  }

  /**
   * Escribe el respaldo en el archivo vinculado. Sin `force` no pisa un archivo que otro origen escribió, ni uno
   * con datos si aquí no hay nada.
   */
  const write = ({ force = false } = {}) =>
    store.runExclusive(BACKUP_LOCK, async () => {
      try {
        const record = await current();
        if (!record) return { status: 'unlinked' };
        const fail = (problem, message = '') => {
          set({ problem, message });
          return { status: problem };
        };
        const blocked = permissionProblem(await permissionOf(record.handle));
        if (blocked) return fail(blocked);
        const existing = await record.handle.getFile();
        const made = await service.exportBlob();
        if (!force && existing.size) {
          const header = await readBackupHeader(existing);
          if (!header || header.originId !== (await service.originId())) return fail('conflict');
          if (isEmptySummary(made.summary) && !isEmptySummary(header.summary)) return fail('empty');
        }
        const writable = await record.handle.createWritable();
        try {
          await writable.write(made.blob);
          await writable.close();
        } catch (error) {
          await writable.abort?.().catch(() => {});
          throw error;
        }
        await service.markBackedUp('file', made.summary); // estrictamente después de close()
        set({ problem: null, message: '' });
        return { status: 'written' };
      } catch (error) {
        const problem = problemOf(error);
        set({ problem, message: error?.message ?? '' });
        return { status: problem };
      }
    });

  /** Selectores (requieren un gesto del usuario). null si se cancela. */
  const picking = async (open) => {
    try {
      return await open();
    } catch (error) {
      if (error?.name === 'AbortError') return null;
      throw error;
    }
  };

  return {
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load,
    write,
    /** Un archivo NUEVO (si se elige uno existente, el navegador lo vacía). */
    pickNew: () => picking(() => win.showSaveFilePicker(PICKER_OPTIONS)),
    /** Un respaldo que ya existe: se abre sin tocarlo. */
    pickExisting: () => picking(async () => (await win.showOpenFilePicker(OPEN_OPTIONS))[0] ?? null),
    /** Pide permiso de escritura (idealmente dentro de un gesto). Si no se concede, quedará en pausa. */
    async askToWrite(handle) {
      try {
        if ((await permissionOf(handle)) === 'granted') return true;
        return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted';
      } catch {
        return false;
      }
    },
    async link(handle) {
      await handles.put({ key: KEY, handle, name: handle.name, linkedAt: new Date().toISOString() });
      set({ linked: true, name: handle.name, problem: null, message: '' });
    },
    /** Para recuperar datos: abre el archivo vinculado solo en lectura (requiere un gesto). null si no hay. */
    async openLinked() {
      const record = await current();
      if (!record) return null;
      if ((await permissionOf(record.handle, 'read')) !== 'granted') {
        if ((await record.handle.requestPermission({ mode: 'read' })) !== 'granted') {
          throw new Error('Sin permiso para leer el archivo vinculado');
        }
      }
      return record.handle.getFile();
    },
    /** Vuelve a pedir permiso (gesto del usuario) y escribe. */
    async resume() {
      const record = await current();
      if (!record) return { status: 'unlinked' };
      if ((await permissionOf(record.handle)) !== 'granted') {
        const answer = await record.handle.requestPermission({ mode: 'readwrite' });
        if (answer !== 'granted') {
          set({ problem: 'paused' });
          return { status: 'paused' };
        }
      }
      return write();
    },
    async unlink() {
      await handles.delete();
      set({ linked: false, name: '', problem: null, message: '' });
    },
  };
}
