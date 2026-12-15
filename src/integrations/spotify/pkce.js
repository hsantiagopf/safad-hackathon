/**
 * Utilidades PKCE (RFC 7636). Usa Web Crypto: disponible en contextos seguros
 * (https, http://localhost y http://127.0.0.1) y en Node.
 */
export function base64Url(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomString(byteLength, cryptoImpl = globalThis.crypto) {
  const bytes = new Uint8Array(byteLength);
  cryptoImpl.getRandomValues(bytes);
  return base64Url(bytes);
}

/** 64 bytes aleatorios → 86 caracteres (el RFC exige entre 43 y 128). */
export const generateVerifier = (cryptoImpl) => randomString(64, cryptoImpl);

export const randomState = (cryptoImpl) => randomString(16, cryptoImpl);

export async function challengeFromVerifier(verifier, cryptoImpl = globalThis.crypto) {
  const digest = await cryptoImpl.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}
