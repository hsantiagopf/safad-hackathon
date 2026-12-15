/** Instantánea profunda: protege de mutaciones posteriores y detecta valores no clonables al llamar, no al vaciar. */
export const snapshot = (value) => structuredClone(value);

export function stripFields(record, fields) {
  const out = { ...record };
  for (const field of fields) delete out[field];
  return out;
}
