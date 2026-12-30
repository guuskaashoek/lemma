"use client";
/** Log out. Without a connection it says so, instead of ending on the browser's error page. */
import { logoutAction } from "@/app/actions/auth";
import { useT } from "@/i18n/client";
import { Alert } from "./ui";
import { useFormAction } from "./use-form-action";

export function LogoutButton() {
  const { t } = useT();
  const { state, form, pending } = useFormAction(logoutAction);
  return (
    <form {...form}>
      <button disabled={pending} className="text-muted hover:text-fg">
        {t("logout")}
      </button>
      {state?.error && (
        <div className="absolute top-full right-4 mt-2 max-w-xs rounded-lg bg-bg shadow-2xl">
          <Alert kind="error">{state.error}</Alert>
        </div>
      )}
    </form>
  );
}
