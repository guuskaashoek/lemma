"use client";
/**
 * `useActionState` for the account forms, with two differences once the page has
 * loaded: what you typed stays when the server says no (React empties a form
 * after its action, also on an error), and a lost connection gives a message in
 * the form instead of an error page. Without JavaScript the form still posts to
 * the server action itself.
 */
import { unstable_rethrow } from "next/navigation";
import { startTransition, useActionState, useState, type FormEvent, type KeyboardEvent } from "react";
import type { FormState } from "@/app/actions/auth";
import { useT } from "@/i18n/client";

export function useFormAction(serverAction: (prev: FormState, form: FormData) => Promise<FormState>) {
  const { t } = useT();
  const [posted, action] = useActionState(serverAction, undefined);
  const [answer, setAnswer] = useState<{ state: FormState } | null>(null);
  const [pending, setPending] = useState(false);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    setPending(true);
    startTransition(async () => {
      try {
        const state = await serverAction(undefined, data);
        setAnswer({ state });
        if (state?.ok) form.reset();
      } catch (err) {
        unstable_rethrow(err); // a redirect: the form did its work
        setAnswer({ state: { error: t("notReached") } });
      }
      setPending(false);
    });
  };

  // Holding Enter is one press: a wrong password used to go out again and again until the account was locked.
  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === "Enter" && e.repeat) e.preventDefault();
  };

  return { state: answer ? answer.state : posted, pending, form: { action, onSubmit, onKeyDown } };
}
