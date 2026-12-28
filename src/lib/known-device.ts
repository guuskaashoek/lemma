/**
 * Known-device cookie: lets someone who has logged in from this browser before
 * keep logging in while a stranger hammers their address.
 *
 * The per-address login limit (5 per 15 min) and the total limit (300 per
 * 15 min) can be used up by anyone who knows or guesses an address, which
 * locked the real owner out for as long as the posts went on. A browser that
 * carries a valid cookie for the address it logs in with gets its own
 * per-address allowance instead (see `allowAuthAttempt`). Only a successful
 * login, registration or password change hands the cookie out, and it is tied
 * to the password hash at that moment: after a password change or an admin
 * reset, older cookies (also those of whoever once knew the old password) stop
 * counting.
 *
 * `__Host-` in production: Secure, path /, no Domain, so a sibling *.guuss.com
 * site can neither read nor overwrite it.
 */
import "server-only";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, schema } from "@/db";
import { KNOWN_DEVICE_MAX_AGE_S, signKnownDevice, verifyKnownDevice } from "./known-device-token";

const PROD = process.env.NODE_ENV === "production";
const NAME = PROD ? "__Host-lemma_device" : "lemma_device";
const secret = () => process.env.BETTER_AUTH_SECRET ?? "";

/** The account's current password hash ("" if the address has none). */
export function passwordStamp(email: string): string {
  const row = db
    .select({ password: schema.account.password })
    .from(schema.account)
    .innerJoin(schema.user, eq(schema.user.id, schema.account.userId))
    .where(and(eq(schema.user.email, email.toLowerCase()), eq(schema.account.providerId, "credential")))
    .get();
  return row?.password ?? "";
}

/** Marks this browser as known for `email` (call from a server action, after the password is set). */
export async function rememberDevice(email: string): Promise<void> {
  const stamp = passwordStamp(email);
  if (!secret() || !stamp) return;
  (await cookies()).set(NAME, signKnownDevice(secret(), email, stamp), {
    httpOnly: true,
    secure: PROD,
    sameSite: "lax",
    path: "/",
    maxAge: KNOWN_DEVICE_MAX_AGE_S,
  });
}

/** True if this browser has logged in to `email` before. */
export async function isKnownDevice(email: string): Promise<boolean> {
  const value = (await cookies()).get(NAME)?.value;
  if (!value) return false;
  return verifyKnownDevice(secret(), email, passwordStamp(email), value);
}
