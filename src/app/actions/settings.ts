"use server";
/**
 * Server actions for onboarding, settings and the account itself
 * (change password, delete account).
 */
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { getT } from "@/i18n/server";
import { auth } from "@/lib/auth";
import { isKnownDevice, rememberDevice } from "@/lib/known-device";
import { oneAtATime } from "@/lib/one-at-a-time";
import { revokeAllResetTokens, revokeResetTokens } from "@/lib/password-reset";
import { getPrefs, setPrefsCookie } from "@/lib/prefs";
import { allowAuthAttempt } from "@/lib/rate-limit";
import { getCurrentUser, requireUser } from "@/lib/session";
import { changePasswordSchema, settingsSchema, type SettingsInput } from "@/lib/validation";
import { isLocale, type Locale } from "@/i18n/locale";
import type { FormState } from "./auth";

/**
 * Saves settings. Onboarding sends everything (with `finish`); the settings page
 * only what was changed there, so two open tabs do not undo each other.
 */
export async function saveSettingsAction(
  input: Partial<SettingsInput>,
  finish = false,
): Promise<{ ok: true } | { ok: false; signedOut: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, signedOut: true };
  const parsed = settingsSchema.partial().safeParse(input);
  if (!parsed.success) return { ok: false, signedOut: false };
  const values = { ...parsed.data, ...(finish ? { onboardedAt: new Date() } : {}) };
  db.insert(schema.userSettings)
    .values({ userId: user.id, ...values })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { ...values, userId: user.id } })
    .run();
  const now = db.select().from(schema.userSettings).where(eq(schema.userSettings.userId, user.id)).get()!;
  await setPrefsCookie({
    locale: now.locale,
    theme: now.theme,
    font: now.font,
    size: now.textSize,
    tts: now.ttsEnabled,
    ttsRate: now.ttsRate,
  });
  if (finish) redirect("/learn");
  return { ok: true };
}

/** Changes only the language (also works before logging in). */
export async function setLocaleAction(locale: Locale): Promise<void> {
  if (!isLocale(locale)) return;
  const prefs = await getPrefs();
  await setPrefsCookie({ ...prefs, locale });
}

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  const parsed = changePasswordSchema.safeParse({
    currentPassword: form.get("currentPassword"),
    newPassword: form.get("newPassword"),
  });
  if (!parsed.success) return { error: t("errPasswordShort") };
  // The current password is checked here, so guessing it counts like a login.
  if (!(await allowAuthAttempt("login", user.email, { knownDevice: await isKnownDevice(user.email) }))) {
    return { error: t("errTooMany") };
  }
  try {
    const requestHeaders = await headers();
    await oneAtATime(user.id, async () => {
      // Checks the session and the current password again, now that it is our turn.
      await auth.api.changePassword({
        body: { ...parsed.data, revokeOtherSessions: true },
        headers: requestHeaders,
      });
      // A reset link handed out before the change no longer works either.
      revokeResetTokens(user.id);
    });
  } catch {
    return { error: t("errInvalidLogin") };
  }
  // The new password ends every older known-device cookie, this browser's too:
  // hand this one a fresh cookie.
  await rememberDevice(user.email);
  // Not a plain answer: Next draws the page again with the session this request
  // came in with, which has just ended, and that sent people to the roadmap
  // without a word. A redirect is drawn with the new session.
  redirect("/settings?password=changed");
}

/**
 * Deletes the account and, through ON DELETE CASCADE, every piece of data
 * that belongs to it. The password is asked again as confirmation.
 */
export async function deleteAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const { t } = await getT();
  const password = String(form.get("password") ?? "");
  if (!(await allowAuthAttempt("login", user.email, { knownDevice: await isKnownDevice(user.email) }))) {
    return { error: t("errTooMany") };
  }
  // Same bound as the login form: hashing a megabyte-long guess is wasted work.
  if (password.length > 128) return { error: t("errInvalidLogin") };

  const ctx = await auth.$context;
  const deleted = await oneAtATime(user.id, async () => {
    const account = await ctx.internalAdapter.findCredentialAccount(user.id);
    if (!account?.password || !(await ctx.password.verify({ password, hash: account.password }))) return false;
    db.delete(schema.user).where(eq(schema.user.id, user.id)).run();
    return true;
  });
  if (!deleted) return { error: t("errInvalidLogin") };
  if (user.isAdmin) revokeAllResetTokens();
  const prefs = await getPrefs();
  await setPrefsCookie(prefs);
  redirect("/");
}
