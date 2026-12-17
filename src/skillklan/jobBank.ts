import "server-only";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/db";
import { getCurrentUser } from "@/utils/user.utils";
import { getJobBankDirectory } from "./cabinetApi";
import { sharedAnswer, viewerCabinetId } from "./mentorPlans";
import { OFFER_STATUSES, type BankRow } from "./jobBankView";

export const loadJobBankAccess = cache(async () => {
  const viewer = await viewerCabinetId();
  if (viewer === null) return null;
  // Every filter of the shared bank renders the page again: one answer per
  // viewer for 30 s, as the contract allows, not a backend call per click.
  return sharedAnswer(`${viewer}:job-bank-directory`, () => getJobBankDirectory(viewer));
});

const offerStatuses = OFFER_STATUSES;
const offer = { value: { in: offerStatuses } };
const interview = { value: "interview" };
const stageStatus = (status: Prisma.JobStatusWhereInput) => ({ StageType: { Status: status } });
const pageSize = 30;
const sharedVisibility: Prisma.JobWhereInput = {
  OR: [
    { applied: true },
    { Status: { value: { in: ["interview", ...offerStatuses] } } },
    { stages: { some: { OR: [stageStatus(offer), stageStatus(interview)] } } },
  ],
};

// Every row of the shared job bank page (D209): the page filters, sorts and
// pages them itself (`jobBankView.ts`), so search ignores case in Ukrainian
// too, which SQLite's `contains` does not. Capped — the newest first.
export const BANK_ROW_LIMIT = 5000;

export async function loadSharedBankRows({ studentId }: { studentId?: number }): Promise<{
  access: NonNullable<Awaited<ReturnType<typeof loadJobBankAccess>>>;
  rows: BankRow[];
  ownerOf: Map<string, number>;
  truncated: boolean; // the cap was hit — older rows are left out, and the page says so
} | null> {
  const access = await loadJobBankAccess();
  if (!access) return null;
  if (studentId !== undefined && (!access.canViewStudentBanks || !access.students.has(studentId))) return null;
  const ownerIds = studentId === undefined ? [...access.students.keys()] : [studentId];
  const jobs = await prisma.job.findMany({
    where: {
      User: { cabinetUserId: { in: ownerIds } },
      // One student's complete bank for a mentor (D181); everyone's
      // applications, interviews and offers otherwise (D180).
      ...(studentId === undefined ? sharedVisibility : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: BANK_ROW_LIMIT + 1,
    select: {
      id: true, applied: true, appliedDate: true, createdAt: true, jobUrl: true,
      Company: { select: { value: true } },
      JobTitle: { select: { value: true } },
      Status: { select: { value: true, label: true } },
      User: { select: { cabinetUserId: true } },
      stages: {
        where: studentId === undefined ? { OR: [stageStatus(offer), stageStatus(interview)] } : undefined,
        orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
        select: { occurredAt: true, StageType: { select: { Status: { select: { value: true, label: true } } } } },
      },
    },
  });
  const truncated = jobs.length > BANK_ROW_LIMIT;
  if (truncated) console.warn(`[job-bank] more than ${BANK_ROW_LIMIT} rows — the oldest are left out`);
  const ownerOf = new Map<string, number>();
  const rows = jobs.slice(0, BANK_ROW_LIMIT).map((job): BankRow => {
    const owner = job.User.cabinetUserId;
    if (owner !== null) ownerOf.set(job.id, owner);
    return {
      id: job.id,
      company: job.Company.value,
      title: job.JobTitle.value,
      jobUrl: job.jobUrl,
      applied: job.applied,
      appliedDate: job.appliedDate,
      createdAt: job.createdAt,
      status: job.Status,
      stages: job.stages.map((stage) => ({ occurredAt: stage.occurredAt, status: stage.StageType.Status })),
      firstName: owner === null ? null : access.students.get(owner)?.firstName ?? null,
    };
  });
  return { access, rows, ownerOf, truncated };
}

export async function loadJobBank({
  studentId,
  company,
  offersOnly,
  page = 1,
  personal,
  day,
}: {
  studentId?: number;
  company?: string;
  offersOnly?: boolean;
  page?: number;
  personal?: boolean;
  day?: { start: Date; end: Date };
}) {
  const personalUser = personal ? await getCurrentUser() : null;
  const access = personal ? null : await loadJobBankAccess();
  if (!personalUser && !access) return null;
  if (studentId !== undefined && (!access?.canViewStudentBanks || !access.students.has(studentId))) return null;
  const ownerIds = studentId === undefined ? [...(access?.students.keys() ?? [])] : [studentId];
  const visibility: Prisma.JobWhereInput = studentId === undefined && !personal ? sharedVisibility : {};
  const where: Prisma.JobWhereInput = {
    ...(personalUser ? { userId: personalUser.id } : { User: { cabinetUserId: { in: ownerIds } } }),
    AND: [
      visibility,
      company ? { Company: { value: { contains: company } } } : {},
      offersOnly ? { OR: [{ Status: offer }, { stages: { some: stageStatus(offer) } }] } : {},
      day ? { applied: true, appliedDate: { gte: day.start, lte: day.end } } : {},
    ],
  };
  const rows = await prisma.job.findMany({
    where,
    orderBy: day ? [{ appliedDate: "desc" }, { id: "desc" }] : [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize + 1,
    select: {
      id: true, appliedDate: true,
      Company: { select: { value: true } },
      JobTitle: { select: { value: true } },
      Status: { select: { value: true, label: true } },
      User: { select: { cabinetUserId: true } },
      stages: {
        where: studentId === undefined ? { OR: [stageStatus(offer), stageStatus(interview)] } : undefined,
        orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
        select: { occurredAt: true, StageType: { select: { Status: { select: { value: true, label: true } } } } },
      },
    },
  });
  return {
    rows: rows.slice(0, pageSize).map(({ User, ...row }) => ({
      ...row,
      firstName: User.cabinetUserId === null ? null : access?.students.get(User.cabinetUserId)?.firstName ?? null,
    })),
    hasNext: rows.length > pageSize,
  };
}
