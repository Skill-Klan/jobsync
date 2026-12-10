"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { toastError, toastSuccess } from "@/lib/toast";
import { useFormatDate, useTranslations } from "@/i18n/client";
import type { DatePattern } from "@/i18n/dates";
import {
  type ClaudeConnectionView,
  disconnectClaude,
  listClaudeConnections,
} from "@/actions/claude.actions";

const WHEN: DatePattern = { en: "PP, p", uk: "d MMM yyyy, HH:mm" };

// Settings → «Claude» (owner 2026-12-10, D188, D189): how the student adds
// SkillKlan Job to their own Claude, what Claude may do, and their connections
// with «Відʼєднати». `address` is the MCP endpoint, from the server
// (NEXTAUTH_URL) — the address Claude must be given, not this tab's own.
export default function ClaudeSettings({ address }: { address: string | null }) {
  const t = useTranslations("settings.claude");
  const formatDate = useFormatDate();
  const [connections, setConnections] = useState<ClaudeConnectionView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<ClaudeConnectionView | null>(null);
  const [copied, setCopied] = useState(false);
  const connectionsHeading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    setFailed(false);
    setConnections(null);
    const result = await listClaudeConnections();
    if (result.ok) {
      setConnections(result.connections);
      setFailed(false);
    } else {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const copy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      toastSuccess(t("copied"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toastError();
    }
  };

  const remove = async (id: string) => {
    setBusy(id);
    const result = await disconnectClaude(id);
    setBusy(null);
    if (result.ok) {
      toastSuccess(t("disconnected"));
      setConnections((list) => list?.filter((c) => c.id !== id) ?? null);
      // The row and its button are gone; focus goes to the list's heading.
      connectionsHeading.current?.focus();
    } else {
      toastError(t("disconnectFailed"));
    }
  };

  const can = [
    { icon: Check, text: t("canList") },
    { icon: Check, text: t("canAdd") },
    { icon: Check, text: t("canStatus") },
    { icon: Check, text: t("canNote") },
    { icon: X, text: t("cannotDelete") },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section>
          <h4 className="mb-2 text-sm font-medium">{t("howTitle")}</h4>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>{t("step1")}</li>
            <li>{t("step2")}</li>
            <li>{t("step3")}</li>
            <li>{t("step4")}</li>
          </ol>
        </section>

        {!address && (
          <p role="alert" className="text-sm text-destructive">{t("noAddress")}</p>
        )}
        {address && (
          <section className="space-y-2">
            <Label htmlFor="claude-address">{t("address")}</Label>
            <div className="flex gap-2">
              <Input
                id="claude-address"
                readOnly
                value={address}
                className="font-mono text-sm"
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button type="button" variant="outline" onClick={copy}>
                {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                {copied ? t("copiedShort") : t("copy")}
              </Button>
            </div>
          </section>
        )}

        <section>
          <h4 className="mb-2 text-sm font-medium">{t("canTitle")}</h4>
          <ul className="grid gap-1 text-sm sm:grid-cols-2">
            {can.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-2">
                <Icon
                  className={Icon === X ? "mt-0.5 h-4 w-4 shrink-0 text-destructive" : "mt-0.5 h-4 w-4 shrink-0 text-green-600"}
                  aria-hidden="true"
                />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-t pt-4">
          <h4 ref={connectionsHeading} tabIndex={-1} className="mb-2 text-sm font-medium outline-none">
            {t("connectionsTitle")}
          </h4>
          {failed ? (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert" className="text-sm text-destructive">{t("loadFailed")}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                {t("retry")}
              </Button>
            </div>
          ) : connections === null ? (
            <div role="status">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
              <span className="sr-only">{t("loading")}</span>
            </div>
          ) : connections.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("none")}</p>
          ) : (
            <ul className="divide-y">
              {connections.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{c.name}</span>
                    <span className="text-muted-foreground">
                      {" · "}
                      {t("connectedAt", { date: formatDate(new Date(c.createdAt), WHEN) })}
                      {" · "}
                      {c.lastUsedAt
                        ? t("lastUsedAt", { date: formatDate(new Date(c.lastUsedAt), WHEN) })
                        : t("neverUsed")}
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy === c.id}
                    aria-busy={busy === c.id}
                    onClick={() => setConfirming(c)}
                  >
                    {busy === c.id && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    {t("disconnect")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </CardContent>
      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("confirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = confirming;
                setConfirming(null);
                if (target) void remove(target.id);
              }}
            >
              {t("disconnect")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
