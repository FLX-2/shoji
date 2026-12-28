import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";

/**
 * The phone's page comes over the home network without HTTPS, since a computer at home has no certificate a phone
 * would trust, so what the page and the app say to each other is sealed here instead. Both hold the key the code on
 * screen carries. A message opens only with that key, only as the kind of message it was sealed as, and only as it
 * was sent. The browser's own crypto isn't there on a page without HTTPS, so this uses a small audited library.
 */

const NONCE = 24;

const b64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const bytesOf = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** The key as it stands in the link, which is base64 with letters a link can hold. */
export function keyOf(text: string): Uint8Array | null {
  try {
    const key = bytesOf(text.replace(/-/g, "+").replace(/_/g, "/"));
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

/** A short random name for one message or one phone. */
export const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Seals a message. `as` says what kind it is, and an answer names the message it answers, so neither can be passed
 *  off as another. */
export function seal(key: Uint8Array, as: string, message: unknown): string {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE));
  const text = new TextEncoder().encode(JSON.stringify(message));
  const sealed = xchacha20poly1305(key, nonce, new TextEncoder().encode(as)).encrypt(text);
  const whole = new Uint8Array(NONCE + sealed.length);
  whole.set(nonce);
  whole.set(sealed, NONCE);
  return b64(whole);
}

/** Opens a sealed message, or null when it was sealed with another key, as another kind, or was changed on the way. */
export function unseal<T>(key: Uint8Array, as: string, sealed: string): T | null {
  try {
    const whole = bytesOf(sealed);
    const text = xchacha20poly1305(key, whole.slice(0, NONCE), new TextEncoder().encode(as)).decrypt(whole.slice(NONCE));
    return JSON.parse(new TextDecoder().decode(text)) as T;
  } catch {
    return null;
  }
}
