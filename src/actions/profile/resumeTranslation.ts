import type { Prisma } from "@prisma/client";
import { ensureUniqueTitle } from "@/lib/resumeCopyTitle";
import {
  coerceResumeLang,
  otherResumeLang,
  translateSectionTitle,
  type ResumeLang,
} from "@/models/resumeLanguage.model";
import { resumeCopySelect } from "./shared";
import { cloneResume } from "./resumeClone";

// Not a "use server" module: the database side of a resume in two languages
// (resume builder R7, D176, D177, D179), apart from the session so a test can
// run it on a real database. The server actions in resumeLanguage.ts wrap it.

type Db = Prisma.TransactionClient & {
  $transaction: <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>, options?: { timeout?: number }) => Promise<T>;
};

export class ResumeLanguageError extends Error {
  constructor(public code: "notFound" | "isTranslation" | "hasTranslation" | "languageChanged") {
    super(code);
  }
}

// "EN" / "UA" after the title, so the two versions tell apart wherever a
// resume is picked by its title (a job, an automation).
const TITLE_TAG: Record<ResumeLang, string> = { en: "EN", uk: "UA" };

// The resume's version in the other language: a copy of every entry for the
// person to translate, the builder's own section titles already translated,
// the same look. One per resume: asking again opens the one there is.
export async function makeTranslation(
  db: Db,
  userId: string,
  resumeId: string,
): Promise<{ id: string; language: ResumeLang; created: boolean }> {
  const source = await db.resume.findUnique({
    where: { id: resumeId, profile: { userId } },
    select: { ...resumeCopySelect, translationOfId: true, translation: { select: { id: true, language: true } } },
  });
  if (!source) throw new ResumeLanguageError("notFound");
  if (source.translation) {
    return { id: source.translation.id, language: coerceResumeLang(source.translation.language), created: false };
  }
  // A version made from a version would be a third language; there are two.
  if (source.translationOfId) throw new ResumeLanguageError("isTranslation");

  const from = coerceResumeLang(source.language);
  const to = otherResumeLang(from);
  const existing = await db.resume.findMany({ where: { profile: { userId } }, select: { title: true } });
  const title = ensureUniqueTitle(`${source.title} (${TITLE_TAG[to]})`, existing.map((r) => r.title));

  const created = await db.$transaction(
    async (tx) => {
      // The language may have changed since it was read (another tab): the
      // version must be in the other one, so check again where it is written.
      const now = await tx.resume.findUnique({ where: { id: source.id }, select: { language: true } });
      if (!now || coerceResumeLang(now.language) !== from) throw new ResumeLanguageError("languageChanged");
      return cloneResume(tx, source, { title, language: to, translationOfId: source.id }, (t) =>
        translateSectionTitle(t, from, to),
      );
    },
    { timeout: 15000 },
  );
  return { id: created.id, language: to, created: true };
}

// Which language a resume is written in. Only for a resume on its own: in a
// pair the two languages are fixed, one each.
export async function changeLanguage(
  db: Db,
  userId: string,
  resumeId: string,
  language: ResumeLang,
): Promise<void> {
  const resume = await db.resume.findUnique({
    where: { id: resumeId, profile: { userId } },
    select: { translationOfId: true, translation: { select: { id: true } } },
  });
  if (!resume) throw new ResumeLanguageError("notFound");
  if (resume.translationOfId) throw new ResumeLanguageError("isTranslation");
  if (resume.translation) throw new ResumeLanguageError("hasTranslation");
  // Only while it is still on its own: a version made meanwhile (another tab)
  // fixes the language, and the write then changes nothing.
  const { count } = await db.resume.updateMany({
    where: { id: resumeId, translationOfId: null, translation: { is: null } },
    data: { language: coerceResumeLang(language) },
  });
  if (count === 0) throw new ResumeLanguageError("hasTranslation");
}
