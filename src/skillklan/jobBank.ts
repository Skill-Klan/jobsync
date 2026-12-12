import "server-only";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/db";
import { getCurrentUser } from "@/utils/user.utils";
import { getJobBankDirectory } from "./cabinetApi";
import { viewerCabinetId } from "./mentorPlans";

export const loadJobBankAccess = cache(async () => {
  const viewer = await viewerCabinetId();
  if (viewer === null) return null;
  return getJobBankDirectory(viewer);
});

const offerStatuses = ["offer", "offer-accepted", "offer-declined"];
const offer = { value: { in: offerStatuses } };
const interview = { value: "interview" };
const stageStatus = (status: Prisma.JobStatusWhereInput) => ({ StageType: { Status: status } });
const pageSize = 30;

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
  const visibility: Prisma.JobWhereInput = studentId === undefined && !personal ? {
    OR: [
      { applied: true },
      { Status: { value: { in: ["interview", ...offerStatuses] } } },
      { stages: { some: { OR: [stageStatus(offer), stageStatus(interview)] } } },
    ],
  } : {};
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
