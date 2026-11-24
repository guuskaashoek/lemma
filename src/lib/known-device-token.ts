/**
 * Signed "this browser has logged in to this account before" tokens.
 *
 * The value is `<expiry ms>.<HMAC-SHA256(secret, email + password stamp + expiry)>`.
 * It holds no secret of its own and only vouches for one e-mail address, so a
 * stolen token gives nothing beyond the normal per-address login limit. The
 * stamp is the account's current password hash: a password change or reset
 * ends every token issued before it, so someone who once knew the password
 * cannot keep using up the owner's own allowance afterwards. Kept free of Next
 * imports so it can be unit tested.
 */
import crypto from "node:crypto";

export const KNOWN_DEVICE_MAX_AGE_S = 60 * 60 * 24 * 180;

function mac(secret: string, email: string, stamp: string, expires: number): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`lemma-known-device:v2:${email.toLowerCase()}:${stamp}:${expires}`)
    .digest("base64url");
}

export function signKnownDevice(secret: string, email: string, stamp: string, now = Date.now()): string {
  const expires = now + KNOWN_DEVICE_MAX_AGE_S * 1000;
  return `${expires}.${mac(secret, email, stamp, expires)}`;
}

export function verifyKnownDevice(
  secret: string,
  email: string,
  stamp: string,
  value: string | undefined,
  now = Date.now(),
): boolean {
  if (!secret || !stamp || !value || value.length > 100) return false;
  const m = /^(\d{13})\.([\w-]{43})$/.exec(value);
  if (!m) return false;
  const expires = Number(m[1]);
  if (!(expires > now)) return false;
  const want = Buffer.from(mac(secret, email, stamp, expires));
  const got = Buffer.from(m[2]);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
