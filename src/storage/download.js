/**
 * Descarga un Blob como archivo. Usa una object URL (no una `data:` URI): no triplica la memoria ni choca con
 * los límites de longitud de URL, y la URL se revoca pasado un tiempo para liberar el Blob.
 * Dependencias inyectables para poder probarla en Node.
 */
export function downloadBlob(
  blob,
  filename,
  {
    doc = globalThis.document,
    urlApi = globalThis.URL,
    setTimeoutFn = globalThis.setTimeout,
    revokeAfterMs = 10000,
  } = {}
) {
  const url = urlApi.createObjectURL(blob);
  const anchor = doc.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  doc.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeoutFn(() => urlApi.revokeObjectURL(url), revokeAfterMs);
  return url;
}

export function downloadText(text, filename, mime = 'application/json;charset=utf-8', options) {
  return downloadBlob(new Blob([text], { type: mime }), filename, options);
}
