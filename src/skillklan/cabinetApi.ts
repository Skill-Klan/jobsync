// Calls to the SkillKlan backend for the cabinet login (contract:
// docs/contracts/backend-login.md):
//
//   exchangeLoginCode — trade the one-time code the cabinet posted for the
//                       person behind it;
//   getCabinetAccess — is that person still allowed in, and with which role
//                       (re-checked at least every 5 minutes, see auth.config);
//   checkCabinetAccess — the same, yes or no.
//
// Fail closed, always: missing configuration, a timeout, a non-200 answer or
// an answer of the wrong shape all mean "no". No retries — the exchange is not
// idempotent (the code burns on first use), and a check that failed is simply
// a sign-out, not something to hammer the backend about.
//
// Edge-safe (fetch only): auth.config runs it inside middleware.
// The code itself is never logged — while it is alive it proves who you are.

export const CABINET_API_TIMEOUT_MS = 5000;

// The roles the backend lets in (owner: students D22, the admin D23, the QA
// moderator D81 — 2026-10-19; the test mentor D99 — 2026-11-05). Any other
// answer is no role. A mentor has no admin rights here (managesSkillklanJob).
export const CABINET_ROLES = ["student", "admin", "qa_moderator", "mentor"] as const;
export type CabinetRole = (typeof CABINET_ROLES)[number];

export function isCabinetRole(value: unknown): value is CabinetRole {
  return typeof value === "string" && (CABINET_ROLES as readonly string[]).includes(value);
}

// Who manages SkillKlan Job for everyone — sees and changes Settings →
// «Функції»: the admin, and since 2026-10-19 the QA moderator too (owner,
// D81: "access the same as the admin's").
export function managesSkillklanJob(role: CabinetRole | null | undefined): boolean {
  return role === "admin" || role === "qa_moderator";
}

export type CabinetIdentity = {
  userId: number;
  role: CabinetRole;
  name: string;
};

// The role is the backend's (SkillKlan rules §1): SkillKlan Job keeps no copy
// of it, only the answer of the last check in the session token.
export type CabinetAccess = { allowed: boolean; role: CabinetRole | null };

const NO_ACCESS: CabinetAccess = { allowed: false, role: null };

function backend(): { base: string; secret: string } | null {
  const base = process.env.SKILLKLAN_API_URL;
  const secret = process.env.JOBSYNC_API_SECRET;
  if (!base || !secret) return null;
  return { base: base.replace(/\/+$/, ""), secret };
}

async function call(path: string, init: RequestInit): Promise<unknown | null> {
  const config = backend();
  if (!config) return null;
  // One deadline for the whole call — connect, answer and body.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CABINET_API_TIMEOUT_MS);
  try {
    const res = await fetch(`${config.base}${path}`, {
      ...init,
      headers: { ...(init.headers ?? {}), "x-jobsync-secret": config.secret },
      cache: "no-store",
      signal: controller.signal,
    });
    if (res.status !== 200) return null;
    const body = (await res.json()) as { success?: unknown; data?: unknown };
    return body && body.success === true ? body.data ?? null : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function exchangeLoginCode(code: string): Promise<CabinetIdentity | null> {
  if (typeof code !== "string" || code.length === 0) return null;
  const data = (await call("/api/jobsync/login-code/exchange", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
  })) as Partial<CabinetIdentity> | null;
  if (
    !data ||
    !Number.isSafeInteger(data.userId) ||
    (data.userId as number) <= 0 ||
    !isCabinetRole(data.role)
  ) {
    return null;
  }
  return {
    userId: data.userId as number,
    role: data.role as CabinetRole,
    name: typeof data.name === "string" ? data.name : "",
  };
}

export async function getCabinetAccess(userId: number): Promise<CabinetAccess> {
  if (!Number.isSafeInteger(userId) || userId <= 0) return NO_ACCESS;
  const data = (await call(`/api/jobsync/users/${userId}/access`, { method: "GET" })) as
    | { allowed?: unknown; role?: unknown }
    | null;
  if (!data || data.allowed !== true) return NO_ACCESS;
  // A role we do not know is no role — never read as one that manages.
  const role = isCabinetRole(data.role) ? data.role : null;
  return { allowed: true, role };
}

export async function checkCabinetAccess(userId: number): Promise<boolean> {
  return (await getCabinetAccess(userId)).allowed;
}

// ---- Study plans: mentors and their students --------------------------------
// docs/contracts/study-plans-mentors.md. The viewer is in the path, so the
// backend decides what this viewer may see; this app never repeats its rules.

export type Mentor = { mentorId: number; name: string; direction: string };
export type MentorStudent = { userId: number; name: string };

const isId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

function mentorOf(raw: unknown): Mentor | null {
  if (typeof raw !== "object" || raw === null) return null;
  const m = raw as Record<string, unknown>;
  if (!isId(m.mentorId)) return null;
  return {
    mentorId: m.mentorId,
    name: typeof m.name === "string" ? m.name : "",
    direction: typeof m.direction === "string" ? m.direction : "",
  };
}

function studentsOf(data: unknown): MentorStudent[] | null {
  const list = (data as { students?: unknown } | null)?.students;
  if (!Array.isArray(list)) return null;
  const out: MentorStudent[] = [];
  for (const raw of list) {
    const s = raw as Record<string, unknown> | null;
    if (!s || typeof s !== "object" || !isId(s.userId)) continue;
    out.push({ userId: s.userId, name: typeof s.name === "string" ? s.name : "" });
  }
  return out;
}

// Is the viewer a mentor themself («My students», D98)? `{ mentor: null }` —
// the backend answered: not a mentor. `null` — it did not answer. Both show no
// «My students», but only the first is an answer worth sharing for 30 s.
export async function getViewerMentor(viewerId: number): Promise<{ mentor: Mentor | null } | null> {
  if (!isId(viewerId)) return null;
  const data = (await call(`/api/jobsync/users/${viewerId}/mentor`, { method: "GET" })) as { mentor?: unknown } | null;
  return data && typeof data === "object" ? { mentor: mentorOf(data.mentor) } : null;
}

// The mentors this viewer may pick. `null` — could not be loaded.
export async function listMentors(viewerId: number): Promise<Mentor[] | null> {
  if (!isId(viewerId)) return null;
  const data = (await call(`/api/jobsync/users/${viewerId}/mentors`, { method: "GET" })) as { mentors?: unknown } | null;
  if (!data || !Array.isArray(data.mentors)) return null;
  return data.mentors.map(mentorOf).filter((m): m is Mentor => m !== null);
}

// One mentor's students. `null` — could not be loaded.
export async function listMentorStudents(viewerId: number, mentorId: number): Promise<MentorStudent[] | null> {
  if (!isId(viewerId) || !isId(mentorId)) return null;
  return studentsOf(await call(`/api/jobsync/users/${viewerId}/mentors/${mentorId}/students`, { method: "GET" }));
}

// The current mentors of one student (shared documents, D120, D126): the
// backend answers only the student themself or one of their mentors. `[]` —
// the student has no mentor (or the viewer may not ask); `null` — could not be
// loaded.
export async function listStudentMentors(viewerId: number, studentId: number): Promise<Mentor[] | null> {
  if (!isId(viewerId) || !isId(studentId)) return null;
  const data = (await call(`/api/jobsync/users/${viewerId}/students/${studentId}/mentors`, { method: "GET" })) as {
    mentors?: unknown;
  } | null;
  if (!data || !Array.isArray(data.mentors)) return null;
  return data.mentors.map(mentorOf).filter((m): m is Mentor => m !== null);
}

// Students without a mentor. `null` — could not be loaded.
export async function listStudentsWithoutMentor(viewerId: number): Promise<MentorStudent[] | null> {
  if (!isId(viewerId)) return null;
  return studentsOf(await call(`/api/jobsync/users/${viewerId}/students-without-mentor`, { method: "GET" }));
}

// `fullName` — only for a viewer who may open single banks; `null` when the
// student has no name at all (an account with no school record).
export type JobBankStudent = { userId: number; firstName: string | null; fullName?: string | null };

export async function getJobBankDirectory(viewerId: number) {
  if (!isId(viewerId)) return null;
  const data = (await call(`/api/jobsync/users/${viewerId}/job-bank-directory`, { method: "GET" })) as {
    canViewStudentBanks?: unknown;
    students?: unknown;
  } | null;
  if (typeof data?.canViewStudentBanks !== "boolean" || !Array.isArray(data.students)) return null;
  const students = new Map<number, JobBankStudent>();
  for (const entry of data.students) {
    const student = entry as Partial<JobBankStudent> | null;
    if (!student || !isId(student.userId) || students.has(student.userId)) return null;
    if (student.firstName !== null && typeof student.firstName !== "string") return null;
    if (data.canViewStudentBanks && student.fullName !== null && typeof student.fullName !== "string") return null;
    students.set(student.userId, {
      userId: student.userId,
      firstName: student.firstName?.trim() || null,
      ...(data.canViewStudentBanks ? { fullName: student.fullName?.trim() || null } : {}),
    });
  }
  return { canViewStudentBanks: data.canViewStudentBanks, students };
}
