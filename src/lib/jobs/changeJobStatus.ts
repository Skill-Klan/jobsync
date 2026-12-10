import prisma from "@/lib/db";
import { appendStatusStage } from "@/actions/job/shared";
import { jobFieldsForStage } from "@/actions/jobStage/shared";
import { resolveStageTypeForStatusId } from "@/lib/jobs/resolve";

// One way to change a job's status, for the job page and for the student's
// Claude alike: the stage history gets the new stage, and the job's fields
// (applied, applied date) follow it. Null when the job is not this person's.
export async function changeJobStatus(
  userId: string,
  jobId: string,
  status: { id: string; value: string },
) {
  const owned = await prisma.job.count({ where: { id: jobId, userId } });
  if (owned === 0) return null;

  // Outside the transaction on purpose: this resolve can create a row, and
  // it writes through the base client (D4).
  const stageTypeId = await resolveStageTypeForStatusId(status.id, userId);

  return prisma.$transaction(async (tx: any) => {
    await appendStatusStage(tx, jobId, status.id, stageTypeId, userId);
    const existing = await tx.job.findFirst({
      where: { id: jobId, userId },
      select: { appliedDate: true },
    });
    return tx.job.update({
      where: { id: jobId, userId },
      data: jobFieldsForStage(status.value, status.id, null, existing?.appliedDate ?? null),
    });
  });
}
