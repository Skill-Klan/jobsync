"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import { deleteDocument } from "@/actions/document.actions";
import { useTranslations } from "@/i18n/client";
import { toastError } from "@/lib/toast";

// «Видалити» (D160–D162): shown only to whoever may delete the document (the page
// asks canDeleteDocument); asks first — it goes to «Кошик» for 30 days (D161).
// The server checks it all again.
const TRASH_DAYS = 30;

export default function DeleteDocumentButton({ id }: { id: string }) {
  const t = useTranslations("documents");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const confirm = () =>
    startTransition(async () => {
      const result = await deleteDocument(id).catch(() => null);
      setOpen(false);
      if (!result?.success) {
        toastError(result?.message);
        return;
      }
      router.push("/dashboard/documents");
    });
  return (
    <>
      <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setOpen(true)}>
        <Trash2 className="mr-1 h-4 w-4" aria-hidden />
        {t("trash.delete")}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("trash.confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("trash.confirmText", { days: TRASH_DAYS })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("trash.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                confirm();
              }}
            >
              {t("trash.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
