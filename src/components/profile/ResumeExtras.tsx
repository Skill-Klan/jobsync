"use client";
// Resume builder R1: projects, languages and volunteering in the profile — the
// form dialog and the cards. They come with the catalog templates, behind the
// «Шаблони резюме» switch (the actions refuse while it is off).
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Pencil, Trash2, ExternalLink } from "lucide-react";
import {
  LANGUAGE_LEVELS,
  ResumeLanguage,
  ResumeProject,
  ResumeSection,
  ResumeVolunteering,
} from "@/models/profile.model";
import {
  ResumeLanguageFormSchema,
  ResumeProjectFormSchema,
  ResumeVolunteeringFormSchema,
} from "@/models/resumeExtraForm.schema";
import {
  saveResumeLanguage,
  saveResumeProject,
  saveResumeVolunteering,
} from "@/actions/profile/resumeExtras";
import { useFormatDate, useTranslations } from "@/i18n/client";
import { useFeatures } from "@/context/FeaturesContext";
import { toastError, toastSuccess } from "@/lib/toast";
import { FormShell, FormShellFooter } from "./form-shell/FormShell";
import { useInlineAutosave } from "./form-shell/useInlineAutosave";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "../ui/form";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../ui/alert-dialog";
import { DatePicker } from "../DatePicker";
import { MONTH_YEAR } from "./dates";

export type ResumeExtraKind = "project" | "language" | "volunteering";

export type ResumeExtraEntry =
  | { kind: "project"; entry?: ResumeProject }
  | { kind: "language"; entry?: ResumeLanguage }
  | { kind: "volunteering"; entry?: ResumeVolunteering };

type DialogProps = {
  resumeId: string | undefined;
  target: ResumeExtraEntry | null;
  onOpenChange: (open: boolean) => void;
};

const toDate = (value: Date | string | null | undefined) => (value ? new Date(value) : null);

// Text fields come back from react-hook-form as "" when left empty.
function TextField({ name, label, form, multiline }: { name: string; label: string; form: any; multiline?: boolean }) {
  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem className="flex flex-col">
          <FormLabel>{label}</FormLabel>
          <FormControl>
            {multiline ? (
              <Textarea {...field} value={field.value ?? ""} rows={4} />
            ) : (
              <Input {...field} value={field.value ?? ""} />
            )}
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function DateField({ name, label, form }: { name: string; label: string; form: any }) {
  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem className="flex flex-col">
          <FormLabel>{label}</FormLabel>
          <DatePicker field={field} presets={false} isEnabled captionLayout />
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function ProjectForm({ resumeId, entry, onDone, inline }: { resumeId: string; entry?: ResumeProject; onDone: () => void; inline?: boolean }) {
  const t = useTranslations("profile");
  const [isPending, startTransition] = useTransition();
  const form = useForm({
    resolver: zodResolver(ResumeProjectFormSchema),
    defaultValues: {
      id: entry?.id,
      resumeId,
      name: entry?.name ?? "",
      role: entry?.role ?? "",
      url: entry?.url ?? "",
      startDate: toDate(entry?.startDate),
      endDate: toDate(entry?.endDate),
      description: entry?.description ?? "",
    },
  });
  const autosave = useInlineAutosave(form, (data) => saveResumeProject(data), !!inline && !!entry);
  const onSubmit = (data: unknown) =>
    startTransition(async () => {
      const res = await saveResumeProject(data);
      if (!res.success) return toastError(res.message);
      toastSuccess(entry ? t("extras.project.updated") : t("extras.project.added"));
      onDone();
    });
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 md:grid-cols-2 gap-4 p-2">
        <TextField form={form} name="name" label={t("extras.project.name")} />
        <TextField form={form} name="role" label={t("extras.project.role")} />
        <div className="md:col-span-2">
          <TextField form={form} name="url" label={t("extras.project.url")} />
        </div>
        <DateField form={form} name="startDate" label={t("extras.project.startDate")} />
        <DateField form={form} name="endDate" label={t("extras.project.endDate")} />
        <div className="md:col-span-2">
          <TextField form={form} name="description" label={t("extras.project.description")} multiline />
        </div>
        <FormShellFooter inline={inline} autosave={autosave} onCancel={onDone} isPending={isPending} saveDisabled={!form.formState.isDirty} />
      </form>
    </Form>
  );
}

function LanguageForm({ resumeId, entry, onDone, inline }: { resumeId: string; entry?: ResumeLanguage; onDone: () => void; inline?: boolean }) {
  const t = useTranslations("profile");
  const [isPending, startTransition] = useTransition();
  const form = useForm({
    resolver: zodResolver(ResumeLanguageFormSchema),
    defaultValues: {
      id: entry?.id,
      resumeId,
      name: entry?.name ?? "",
      level: (entry?.level as (typeof LANGUAGE_LEVELS)[number] | undefined) ?? undefined,
    },
  });
  const autosave = useInlineAutosave(form, (data) => saveResumeLanguage(data), !!inline && !!entry);
  const onSubmit = (data: unknown) =>
    startTransition(async () => {
      const res = await saveResumeLanguage(data);
      if (!res.success) return toastError(res.message);
      toastSuccess(entry ? t("extras.language.updated") : t("extras.language.added"));
      onDone();
    });
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 md:grid-cols-2 gap-4 p-2">
        <TextField form={form} name="name" label={t("extras.language.name")} />
        <FormField
          control={form.control}
          name="level"
          render={({ field }) => (
            <FormItem className="flex flex-col">
              <FormLabel>{t("extras.language.level")}</FormLabel>
              <Select value={field.value ?? ""} onValueChange={field.onChange}>
                <FormControl>
                  <SelectTrigger aria-label={t("extras.language.level")}>
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {LANGUAGE_LEVELS.map((level) => (
                    <SelectItem key={level} value={level}>
                      {t(`extras.language.levels.${level}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormShellFooter inline={inline} autosave={autosave} onCancel={onDone} isPending={isPending} saveDisabled={!form.formState.isDirty} />
      </form>
    </Form>
  );
}

function VolunteeringForm({ resumeId, entry, onDone, inline }: { resumeId: string; entry?: ResumeVolunteering; onDone: () => void; inline?: boolean }) {
  const t = useTranslations("profile");
  const [isPending, startTransition] = useTransition();
  const form = useForm({
    resolver: zodResolver(ResumeVolunteeringFormSchema),
    defaultValues: {
      id: entry?.id,
      resumeId,
      organization: entry?.organization ?? "",
      role: entry?.role ?? "",
      startDate: toDate(entry?.startDate) ?? undefined,
      endDate: toDate(entry?.endDate),
      description: entry?.description ?? "",
    },
  });
  const autosave = useInlineAutosave(form, (data) => saveResumeVolunteering(data), !!inline && !!entry);
  const onSubmit = (data: unknown) =>
    startTransition(async () => {
      const res = await saveResumeVolunteering(data);
      if (!res.success) return toastError(res.message);
      toastSuccess(entry ? t("extras.volunteering.updated") : t("extras.volunteering.added"));
      onDone();
    });
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 md:grid-cols-2 gap-4 p-2">
        <TextField form={form} name="organization" label={t("extras.volunteering.organization")} />
        <TextField form={form} name="role" label={t("extras.volunteering.role")} />
        <DateField form={form} name="startDate" label={t("extras.volunteering.startDate")} />
        <DateField form={form} name="endDate" label={t("extras.volunteering.endDate")} />
        <div className="md:col-span-2">
          <TextField form={form} name="description" label={t("extras.volunteering.description")} multiline />
        </div>
        <FormShellFooter inline={inline} autosave={autosave} onCancel={onDone} isPending={isPending} saveDisabled={!form.formState.isDirty} />
      </form>
    </Form>
  );
}

export function ResumeExtraDialog({ resumeId, target, onOpenChange, inline }: DialogProps & { inline?: boolean }) {
  const t = useTranslations("profile");
  // With «Шаблони резюме» off every resume is English and stays so; with it
  // on, the resume has a language of its own (R7, D176).
  const { resumeTemplates } = useFeatures();
  const close = () => onOpenChange(false);
  // A fresh form for every entry opened, so the previous one's values never leak in.
  const formKey = target ? `${target.kind}:${target.entry?.id ?? "new"}` : "none";
  if (!target || !resumeId) return null;
  const editing = !!target.entry;
  return (
    <FormShell
      inline={inline}
      open
      onOpenChange={onOpenChange}
      title={t(editing ? `extras.${target.kind}.editTitle` : `extras.${target.kind}.addTitle`)}
      description={t(resumeTemplates ? "extras.languageHint" : "extras.englishHint")}
      dialogClassName="md:max-w-[40rem] max-h-screen overflow-y-auto"
    >
      {target.kind === "project" && <ProjectForm key={formKey} resumeId={resumeId} entry={target.entry} onDone={close} inline={inline} />}
      {target.kind === "language" && <LanguageForm key={formKey} resumeId={resumeId} entry={target.entry} onDone={close} inline={inline} />}
      {target.kind === "volunteering" && (
        <VolunteeringForm key={formKey} resumeId={resumeId} entry={target.entry} onDone={close} inline={inline} />
      )}
    </FormShell>
  );
}

type CardProps = {
  section: ResumeSection;
  kind: ResumeExtraKind;
  onEdit: (target: ResumeExtraEntry) => void;
  onDelete: (kind: ResumeExtraKind, id: string) => void;
};

function EntryActions({ title, kind, id, onEdit, onDelete }: { title: string; kind: ResumeExtraKind; id: string; onEdit: () => void; onDelete: CardProps["onDelete"] }) {
  const t = useTranslations("profile");
  return (
    <div className="flex gap-1 absolute top-2 right-2">
      <Button title={t("buttons.edit")} variant="ghost" size="icon" className="h-8 w-8" onClick={onEdit}>
        <Pencil className="h-3.5 w-3.5" />
        <span className="sr-only">{t("buttons.edit")}</span>
      </Button>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button title={t("buttons.delete")} variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive">
            <Trash2 className="h-3.5 w-3.5" />
            <span className="sr-only">{t("buttons.delete")}</span>
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t(`extras.${kind}.deleteTitle`)}</AlertDialogTitle>
            <AlertDialogDescription>{t("extras.deleteDescription", { title })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("buttons.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive-bg text-destructive-foreground hover:bg-destructive-bg/90"
              onClick={() => onDelete(kind, id)}
            >
              {t("buttons.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function ResumeExtrasCard({ section, kind, onEdit, onDelete }: CardProps) {
  const t = useTranslations("profile");
  const formatDate = useFormatDate();
  const period = (start?: Date | string | null, end?: Date | string | null, ongoing = false) => {
    const from = start ? formatDate(new Date(start), MONTH_YEAR) : "";
    const to = end ? formatDate(new Date(end), MONTH_YEAR) : ongoing && start ? t("extras.present") : "";
    return [from, to].filter(Boolean).join(" – ");
  };

  return (
    <>
      <CardTitle className="pl-6 py-3">{t(`extras.${kind}.cardTitle`)}</CardTitle>
      {kind === "project" &&
        section.projects?.map((p) => (
          <Card key={p.id}>
            <CardHeader className="p-2 pb-0 flex-row justify-between relative">
              <CardTitle className="text-xl pl-4">{p.name}</CardTitle>
              <EntryActions title={p.name} kind={kind} id={p.id!} onEdit={() => onEdit({ kind, entry: p })} onDelete={onDelete} />
            </CardHeader>
            <CardContent>
              {p.role && <h3>{p.role}</h3>}
              <CardDescription>{period(p.startDate, p.endDate)}</CardDescription>
              {p.description && <p className="mt-1 whitespace-pre-line text-sm">{p.description}</p>}
              {p.url && (
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-blue-500 hover:underline mt-1">
                  {p.url}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </CardContent>
          </Card>
        ))}
      {kind === "language" && (
        <Card>
          <CardContent className="pt-4">
            <ul className="flex flex-col gap-1">
              {section.languages?.map((l) => (
                <li key={l.id} className="flex items-center justify-between relative pr-20 min-h-8">
                  <span>
                    {l.name} — {t(`extras.language.levels.${l.level as (typeof LANGUAGE_LEVELS)[number]}`)}
                  </span>
                  <EntryActions title={l.name} kind={kind} id={l.id!} onEdit={() => onEdit({ kind, entry: l })} onDelete={onDelete} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {kind === "volunteering" &&
        section.volunteering?.map((v) => (
          <Card key={v.id}>
            <CardHeader className="p-2 pb-0 flex-row justify-between relative">
              <CardTitle className="text-xl pl-4">{v.role}</CardTitle>
              <EntryActions title={v.role} kind={kind} id={v.id!} onEdit={() => onEdit({ kind, entry: v })} onDelete={onDelete} />
            </CardHeader>
            <CardContent>
              <h3>{v.organization}</h3>
              <CardDescription>{period(v.startDate, v.endDate, true)}</CardDescription>
              {v.description && <p className="mt-1 whitespace-pre-line text-sm">{v.description}</p>}
            </CardContent>
          </Card>
        ))}
    </>
  );
}
