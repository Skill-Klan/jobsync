import { z } from "zod";
import { whenMissing, vt } from "@/i18n/validation";
import { LANGUAGE_LEVELS } from "./profile.model";

// Forms for the resume builder's R1 sections: projects, languages,
// volunteering. The resume a student writes is in English (D169); the form
// checks only what a section cannot do without.

const optionalText = z.string().trim().max(2000).nullable().optional();

export const ResumeProjectFormSchema = z.object({
  id: z.string().optional(),
  resumeId: z.string(),
  name: z.string({ error: whenMissing("project.name.required") }).trim().min(2).max(200),
  role: z.string().trim().max(200).nullable().optional(),
  url: z.string().trim().max(500).nullable().optional(),
  startDate: z.date().nullable().optional(),
  endDate: z.date().nullable().optional(),
  description: optionalText,
});

export const ResumeLanguageFormSchema = z.object({
  id: z.string().optional(),
  resumeId: z.string(),
  name: z.string({ error: whenMissing("language.name.required") }).trim().min(2).max(100),
  level: z.enum(LANGUAGE_LEVELS, { error: () => vt("language.level.required") }),
});

export const ResumeVolunteeringFormSchema = z.object({
  id: z.string().optional(),
  resumeId: z.string(),
  organization: z
    .string({ error: whenMissing("volunteering.organization.required") })
    .trim()
    .min(2)
    .max(200),
  role: z.string({ error: whenMissing("volunteering.role.required") }).trim().min(2).max(200),
  startDate: z.date({ error: () => vt("volunteering.startDate.required") }),
  endDate: z.date().nullable().optional(),
  description: optionalText,
});

export type ResumeProjectForm = z.infer<typeof ResumeProjectFormSchema>;
export type ResumeLanguageForm = z.infer<typeof ResumeLanguageFormSchema>;
export type ResumeVolunteeringForm = z.infer<typeof ResumeVolunteeringFormSchema>;
