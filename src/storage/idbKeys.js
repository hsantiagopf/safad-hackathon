/**
 * Semántica de claves de IndexedDB (orden, validez, rangos) en JS puro. La usa el backend en memoria para
 * comportarse igual que IndexedDB. Orden de tipos: number < Date < string < binario < array.
 */
const typeRank = (k) => {
  if (typeof k === 'number') return 1;
  if (k instanceof Date) return 2;
  if (typeof k === 'string') return 3;
  if (k instanceof ArrayBuffer || ArrayBuffer.isView(k)) return 4;
  if (Array.isArray(k)) return 5;
  return 0;
};

export function isValidKey(k) {
  switch (typeRank(k)) {
    case 1:
      return !Number.isNaN(k);
    case 2:
      return !Number.isNaN(k.getTime());
    case 3:
    case 4:
      return true;
    case 5:
      return k.every(isValidKey);
    default:
      return false;
  }
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const bytesOf = (k) => (k instanceof ArrayBuffer ? new Uint8Array(k) : new Uint8Array(k.buffer, k.byteOffset, k.byteLength));

export function compareKeys(a, b) {
  const ra = typeRank(a);
  const rb = typeRank(b);
  if (ra === 0 || rb === 0) throw dataError('Clave inválida para comparar');
  if (ra !== rb) return ra < rb ? -1 : 1;
  switch (ra) {
    case 1:
    case 3:
      return cmp(a, b);
    case 2:
      return cmp(a.getTime(), b.getTime());
    case 4: {
      const x = bytesOf(a);
      const y = bytesOf(b);
      const n = Math.min(x.length, y.length);
      for (let i = 0; i < n; i++) {
        const c = cmp(x[i], y[i]);
        if (c !== 0) return c;
      }
      return cmp(x.length, y.length);
    }
    default: {
      const n = Math.min(a.length, b.length);
      for (let i = 0; i < n; i++) {
        const c = compareKeys(a[i], b[i]);
        if (c !== 0) return c;
      }
      return cmp(a.length, b.length);
    }
  }
}

export function dataError(message) {
  const e = new Error(message);
  e.name = 'DataError';
  return e;
}

/**
 * Rangos portables: { only } o cualquier combinación de { gte | gt } y { lte | lt }.
 */
export function inRange(key, range) {
  if (!range) return true;
  if (range.only !== undefined) return compareKeys(key, range.only) === 0;
  if (range.gte !== undefined && compareKeys(key, range.gte) < 0) return false;
  if (range.gt !== undefined && compareKeys(key, range.gt) <= 0) return false;
  if (range.lte !== undefined && compareKeys(key, range.lte) > 0) return false;
  if (range.lt !== undefined && compareKeys(key, range.lt) >= 0) return false;
  return true;
}

/** Un rango con límites cruzados está vacío (IndexedDB lanzaría DataError al construirlo). */
export function rangeIsEmpty(range) {
  if (!range || range.only !== undefined) return false;
  const lower = range.gte !== undefined ? [range.gte, false] : range.gt !== undefined ? [range.gt, true] : null;
  const upper = range.lte !== undefined ? [range.lte, false] : range.lt !== undefined ? [range.lt, true] : null;
  if (!lower || !upper) return false;
  const c = compareKeys(lower[0], upper[0]);
  return c > 0 || (c === 0 && (lower[1] || upper[1]));
}

const readPath = (value, path) => path.split('.').reduce((acc, part) => (acc == null ? undefined : acc[part]), value);

/**
 * Clave de índice de un registro según el keyPath del índice, o undefined si el registro no se indexa
 * (como IndexedDB: valor ausente o no válido como clave => fuera del índice).
 */
export function indexKeyOf(value, keyPath) {
  if (Array.isArray(keyPath)) {
    const parts = keyPath.map((p) => readPath(value, p));
    return parts.every(isValidKey) ? parts : undefined;
  }
  const k = readPath(value, keyPath);
  return isValidKey(k) ? k : undefined;
}
