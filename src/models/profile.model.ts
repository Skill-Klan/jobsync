import { Company, JobLocation, JobTitle, Tag } from "./job.model";

export interface Resume {
  id?: string;
  profileId?: string;
  title: string;
  createdAt?: Date;
  updatedAt?: Date;
  ContactInfo?: ContactInfo;
  ResumeSections?: ResumeSection[];
  FileId?: string;
  File?: File;
  reviewData?: string | null;
  // The resume's own PDF look, JSON (resume builder R2); read with coerceResumeExportSettings.
  exportSettings?: string | null;
  // The language it is written in, "en" or "uk" (R7, D176); read with coerceResumeLang.
  language?: string | null;
  // The second-language version: the resume it was made from (D179).
  translationOfId?: string | null;
  translationOf?: { id: string; language: string } | null;
  translation?: { id: string; language: string } | null;
  _count?: {
    Job?: number;
    ResumeSections?: number;
  };
}

export interface File {
  id?: string;
  fileName: string;
  filePath: string;
  fileType: string;
  uploadedAt?: Date;
  Resume?: Resume;
}

export interface ContactInfo {
  id?: string;
  createdAt: Date;
  updatedAt: Date;
  resumeId: string;
  firstName: string;
  lastName: string;
  headline: string;
  email?: string;
  phone?: string;
  address?: string;
  url1?: string;
  url1Label?: string;
  url2?: string;
  url2Label?: string;
}

export enum SectionType {
  SUMMARY = "summary",
  EXPERIENCE = "experience",
  EDUCATION = "education",
  LICENSE = "license",
  CERTIFICATION = "certification",
  COURSE = "course",
  PROJECT = "project",
  OTHER = "other",
  SKILLS = "skills",
  LANGUAGE = "language",
  VOLUNTEERING = "volunteering",
}

// Resume builder R1: projects, languages and volunteering, behind the «Шаблони
// резюме» switch with the catalog. A resume is in English (D169), so each of
// these sections has a fixed English heading rather than one the student types.
export const LANGUAGE_LEVELS = ["native", "C2", "C1", "B2", "B1", "A2", "A1"] as const;
export type LanguageLevel = (typeof LANGUAGE_LEVELS)[number];

export const EXTRA_SECTION_TYPES: readonly SectionType[] = [
  SectionType.PROJECT,
  SectionType.LANGUAGE,
  SectionType.VOLUNTEERING,
];

// What the profile and the PDF export show while the switch is off: the
// sections stay in the database, they are only not shown.
export function withoutExtraSections<T extends { ResumeSections?: { sectionType: SectionType }[] }>(resume: T): T {
  if (!resume.ResumeSections?.some((s) => EXTRA_SECTION_TYPES.includes(s.sectionType))) return resume;
  return {
    ...resume,
    ResumeSections: resume.ResumeSections.filter((s) => !EXTRA_SECTION_TYPES.includes(s.sectionType)),
  };
}

export interface ResumeProject {
  id?: string;
  name: string;
  role?: string | null;
  url?: string | null;
  startDate?: Date | null;
  endDate?: Date | null;
  description?: string | null;
}

export interface ResumeLanguage {
  id?: string;
  name: string;
  level: string;
}

export interface ResumeVolunteering {
  id?: string;
  organization: string;
  role: string;
  startDate: Date;
  endDate?: Date | null;
  description?: string | null;
}

export interface Skill {
  id?: string;
  category?: string | null;
  order: number;
  tagId: string;
  Tag: Tag;
}

export interface Summary {
  id?: string;
  createdAt?: string;
  updatedAt?: string;
  content: string;
}

export interface SummarySectionForm {
  id?: string;
  resumeId: string;
  sectionTitle: string;
  sectionType: string;
  content: string;
}

export interface LicenseOrCertification {
  id?: string;
  title: string;
  organization: string;
  issueDate?: Date;
  expirationDate?: Date;
  credentialUrl?: string;
}

export interface ResumeSection {
  id?: string;
  resumeId: string;
  sectionTitle: string;
  sectionType: SectionType;
  summary?: Summary;
  workExperiences?: WorkExperience[];
  educations?: Education[];
  licenseOrCertifications?: LicenseOrCertification[];
  skills?: Skill[];
  projects?: ResumeProject[];
  languages?: ResumeLanguage[];
  volunteering?: ResumeVolunteering[];
}

export interface WorkExperience {
  id?: string;
  createdAt?: string;
  updatedAt?: string;
  Company: Company;
  jobTitle: JobTitle;
  location: JobLocation;
  startDate: Date;
  endDate: Date;
  currentJob?: Boolean;
  description: string;
}

export interface Education {
  id?: string;
  createdAt?: string;
  updatedAt?: string;
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startDate: Date;
  endDate?: Date;
  description?: string;
  location: JobLocation;
}

export interface CoverLetter {
  id?: string;
  profileId?: string;
  title: string;
  content: string;
  createdAt?: Date;
  updatedAt?: Date;
  _count?: {
    Job?: number;
  };
}

export type ProfileDocumentType = "resume" | "cover-letter";

export interface ProfileDocument {
  id: string;
  title: string;
  type: ProfileDocumentType;
  createdAt: Date;
  updatedAt: Date;
  jobCount: number;
  FileId?: string;
  content?: string;
  isDefault?: boolean;
  sectionCount?: number;
}
