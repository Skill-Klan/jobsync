"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useWatch, type FieldValues, type UseFormReturn } from "react-hook-form";

// Resume builder R2b (owner 2026-12-09): a section edited in the page saves by
// itself — no Save button. A change is saved once the typing stops; a value the
// form's own rules reject is not sent (the field shows why), and nothing is
// lost when the editor is closed or the page is left within the pause.

export type AutosaveStatus = "idle" | "saving" | "saved" | "invalid" | "failed";
export const AUTOSAVE_DEBOUNCE_MS = 800;

type Result = { success: boolean; message?: string };

export function useInlineAutosave<T extends FieldValues>(
  form: UseFormReturn<T>,
  persist: (values: T) => Promise<Result | undefined>,
  enabled: boolean,
) {
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  const values = useWatch({ control: form.control });
  const key = JSON.stringify(values);
  const persistRef = useRef(persist);
  persistRef.current = persist;
  // What the server holds: the values the form opened with, then each save.
  // Not `isDirty` — several forms load the entry with `keepDefaultValues`,
  // which leaves a just-opened form "dirty" and would save it unchanged.
  const lastSent = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Declared after the form's own seeding effect, so it sees the entry's values.
  useEffect(() => {
    if (enabled && lastSent.current === null) {
      lastSent.current = JSON.stringify(form.getValues());
    }
  }, [enabled, form]);

  const save = useCallback(async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const current = form.getValues();
    const snapshot = JSON.stringify(current);
    if (snapshot === lastSent.current) return true;
    if (!(await form.trigger())) {
      setStatus("invalid");
      return false;
    }
    setStatus("saving");
    const previous = lastSent.current;
    lastSent.current = snapshot;
    const result = await Promise.resolve()
      .then(() => persistRef.current(current))
      .catch(() => undefined);
    if (!result?.success) {
      lastSent.current = previous;
      setStatus("failed");
      return false;
    }
    // Every save action revalidates the resume page, so the cards and the
    // live preview redraw from the server without a refresh here.
    setStatus("saved");
    return true;
  }, [form]);

  useEffect(() => {
    if (!enabled || lastSent.current === null) return;
    if (JSON.stringify(form.getValues()) === lastSent.current) return;
    timer.current = setTimeout(() => void save(), AUTOSAVE_DEBOUNCE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // `key` stands for every value of the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  // Leaving within the pause still saves.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(
    () => () => {
      if (enabled && timer.current) void saveRef.current();
    },
    [enabled],
  );

  return { status, saveNow: save };
}
