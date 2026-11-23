/**
 * Signed "this browser has logged in to this account before" tokens.
 *
 * The value is `<expiry ms>.<HMAC-SHA256(secret, email + expiry)>`. It holds
 * no secret of its own and only vouches for one e-mail address, so a stolen
 * token gives nothing beyond the normal per-address login limit. Kept free of
 * Next imports so it can be unit tested.
 */
import crypto from "node:crypto";

export const KNOWN_DEVICE_MAX_AGE_S = 60 * 60 * 24 * 180;

function mac(secret: string, email: string, expires: number): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`lemma-known-device:v1:${email.toLowerCase()}:${expires}`)
    .digest("base64url");
}

export function signKnownDevice(secret: string, email: string, now = Date.now()): string {
  const expires = now + KNOWN_DEVICE_MAX_AGE_S * 1000;
  return `${expires}.${mac(secret, email, expires)}`;
}

export function verifyKnownDevice(secret: string, email: string, value: string | undefined, now = Date.now()): boolean {
  if (!secret || !value || value.length > 100) return false;
  const m = /^(\d{13})\.([\w-]{43})$/.exec(value);
  if (!m) return false;
  const expires = Number(m[1]);
  if (!(expires > now)) return false;
  const want = Buffer.from(mac(secret, email, expires));
  const got = Buffer.from(m[2]);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
