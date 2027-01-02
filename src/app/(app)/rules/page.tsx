/**
 * Reference: all rule cards, mnemonics and metaphors on one page.
 */
import { RulesView } from "@/components/rules-view";
import { getT } from "@/i18n/server";
import { getRoadmap } from "@/lib/progress";
import { requireOnboardedUser } from "@/lib/session";

export default async function RulesPage() {
  // Every page checks the session itself: Next skips the (app) layout on
  // client-side (RSC) navigations, so the layout guard alone does not run.
  const user = await requireOnboardedUser();
  const openLessons = getRoadmap(user.id).flatMap((r) => r.lessons.filter((l) => l.state !== "locked").map((l) => l.id));
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-4xl font-semibold tracking-tight">{t("rulesTitle")}</h1>
      <p className="mt-2 mb-10 text-lg text-muted">{t("rulesIntro")}</p>
      <RulesView openLessons={openLessons} />
    </div>
  );
}
