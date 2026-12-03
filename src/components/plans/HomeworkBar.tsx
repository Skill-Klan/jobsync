"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FilePlus2, FileText } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useFormatDate, useTranslations } from "@/i18n/client";
import { DATE_PATTERNS } from "@/i18n/dates";
import { toastError } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { HomeworkView, PlanItemView } from "@/skillklan/plans/tree";

// Under a homework (D141–D148): its tag, the document, and what the viewer may do —
// the student adds the document and hands it in; the mentor attached to the
// document accepts it or sends it back. What may be done is the server's answer
// (`canSubmit`, `canReview`); every action is checked again there.

type ActionResult = { success: true } | { success: false; message: string };

export type HomeworkWriter = {
  start?: (itemId: string) => Promise<{ success: true; data: { id: string } } | { success: false; message: string }>;
  submit?: (itemId: string) => Promise<ActionResult>;
  review?: (itemId: string, decision: "accepted" | "returned") => Promise<ActionResult>;
};

type Ask = "submit" | "accepted" | "returned" | null;

const TAG_STYLE: Record<Exclude<HomeworkView["state"], "none">, string> = {
  work: "bg-muted text-foreground",
  submitted: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  accepted: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  returned: "bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-100",
};

export default function HomeworkBar({
  item,
  writer,
  onChange,
}: {
  item: PlanItemView;
  writer: HomeworkWriter;
  // The homework after an action (the tag, and its tasks when «Прийнято» ticks them).
  onChange: (change: (item: PlanItemView) => PlanItemView) => void;
}) {
  const t = useTranslations("plans");
  const formatDate = useFormatDate();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [ask, setAsk] = useState<Ask>(null);
  const hw = item.homework;
  if (!hw) return null;

  const start = () =>
    startTransition(async () => {
      const result = await writer.start?.(item.id).catch(() => null);
      if (result?.success) router.push(`/dashboard/documents/${result.data.id}`);
      else toastError(result?.message);
    });

  const confirm = () => {
    const what = ask;
    setAsk(null);
    startTransition(async () => {
      const result =
        what === "submit"
          ? await writer.submit?.(item.id).catch(() => null)
          : what
            ? await writer.review?.(item.id, what).catch(() => null)
            : null;
      if (!result?.success) {
        toastError(result?.message);
        return;
      }
      onChange((it) => afterAction(it, what!));
    });
  };

  const showStart = hw.state === "none" && !!writer.start;
  const showSubmit = !!writer.submit && hw.canSubmit;
  const showNoMentor = !!writer.submit && hw.state !== "none" && !hw.hasMentor;
  const canAccept = !!writer.review && hw.canReview && hw.state === "submitted";
  const canReturn = !!writer.review && hw.canReview;

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1 text-sm" data-homework-id={item.id}>
      {hw.state !== "none" && (
        <Badge variant="secondary" className={cn("font-normal", TAG_STYLE[hw.state])}>
          {t(`homework.tag.${hw.state}`)}
        </Badge>
      )}
      {hw.submittedAt && hw.state === "submitted" && (
        <span className="text-xs text-muted-foreground">
          {t("homework.submittedAt", { date: formatDate(new Date(hw.submittedAt), DATE_PATTERNS.dateTime) })}
        </span>
      )}
      {hw.changedAfterSubmit && <span className="text-xs text-amber-700 dark:text-amber-300">{t("homework.changedAfterSubmit")}</span>}
      {hw.documentId ? (
        <Link href={`/dashboard/documents/${hw.documentId}`} className="inline-flex items-center gap-1 text-primary hover:underline">
          <FileText className="h-3.5 w-3.5" aria-hidden />
          {t("homework.openDocument")}
        </Link>
      ) : (
        hw.state !== "none" && !writer.start && <span className="text-xs text-muted-foreground">{t("homework.noAccess")}</span>
      )}
      {showStart && (
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={start}>
          <FilePlus2 className="mr-1 h-3.5 w-3.5" aria-hidden />
          {t("homework.addDocument")}
        </Button>
      )}
      {showSubmit && (
        <Button type="button" size="sm" disabled={pending} onClick={() => setAsk("submit")}>
          {t("homework.submit")}
        </Button>
      )}
      {showNoMentor && <span className="text-xs text-muted-foreground">{t("homework.noMentor")}</span>}
      {canAccept && (
        <Button type="button" size="sm" disabled={pending} onClick={() => setAsk("accepted")}>
          {t("homework.accept")}
        </Button>
      )}
      {canReturn && (
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setAsk("returned")}>
          {t("homework.return")}
        </Button>
      )}
      <AlertDialog open={ask !== null} onOpenChange={(open) => !open && setAsk(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t(ask === "submit" ? "homework.submitConfirmTitle" : ask === "accepted" ? "homework.acceptConfirmTitle" : "homework.returnConfirmTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                ask === "submit"
                  ? "homework.submitConfirmDescription"
                  : ask === "accepted"
                    ? "homework.acceptConfirmDescription"
                    : hw.state === "accepted"
                      ? "homework.returnAcceptedDescription"
                      : "homework.returnConfirmDescription",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("homework.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={confirm}>
              {t(ask === "submit" ? "homework.submit" : ask === "accepted" ? "homework.accept" : "homework.return")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// What the page shows right after an action, before the next load; the same as
// the server computes (homework.ts).
function afterAction(item: PlanItemView, what: Exclude<Ask, null>): PlanItemView {
  const hw = item.homework!;
  const ticks = (done: boolean) => item.children.map((c) => (c.kind === "homework_task" ? { ...c, done } : c));
  if (what === "submit") {
    return { ...item, homework: { ...hw, state: "submitted", submittedAt: new Date(), changedAfterSubmit: false, canSubmit: false } };
  }
  if (what === "accepted") {
    return { ...item, children: ticks(true), homework: { ...hw, state: "accepted", changedAfterSubmit: false } };
  }
  return {
    ...item,
    children: hw.state === "accepted" ? ticks(false) : item.children,
    homework: { ...hw, state: "returned", changedAfterSubmit: false, canReview: false },
  };
}
