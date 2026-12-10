"use server";
import prisma from "@/lib/db";
import { handleError } from "@/lib/utils";
import { JobStatus } from "@/models/job.model";
import { revalidatePath } from "next/cache";
import { requireUser } from "../shared";
import { changeJobStatus } from "@/lib/jobs/changeJobStatus";
import { jobsError } from "./errorMessages";

export const updateJobStatus = async (
  jobId: string,
  status: JobStatus,
): Promise<any | undefined> => {
  try {
    const user = await requireUser();

    const job = await changeJobStatus(user.id, jobId, status);
    if (!job) throw new Error(await jobsError("jobNotFound"));

    revalidatePath("/dashboard");
    return { job, success: true };
  } catch (error) {
    const msg = await jobsError("updateStatus");
    return handleError(error, msg);
  }
};

export const saveJobMatchResult = async (
  jobId: string,
  matchScore: number,
  matchData: string,
): Promise<any | undefined> => {
  try {
    const user = await requireUser();

    await prisma.job.update({
      where: { id: jobId, userId: user.id },
      data: { matchScore, matchData },
    });

    return { success: true };
  } catch (error) {
    const msg = await jobsError("saveMatch");
    return handleError(error, msg);
  }
};
