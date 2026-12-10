import type { Prisma } from "@prisma/client";
import type { resumeCopySelect } from "./shared";

// Not a "use server" module: the one place a resume is written out again,
// entry by entry — by «Зробити копію» and by the other-language version
// (resume builder R7, D179), so the two never copy different things.

type Tx = Prisma.TransactionClient;
export type ResumeCopySource = Prisma.ResumeGetPayload<{ select: typeof resumeCopySelect }>;

export type CloneTarget = {
  title: string;
  language?: string;
  translationOfId?: string;
};

export async function cloneResume(
  tx: Tx,
  source: ResumeCopySource,
  target: CloneTarget,
  sectionTitle: (title: string) => string = (title) => title,
): Promise<{ id: string }> {
  const newResume = await tx.resume.create({
    data: {
      profileId: source.profileId,
      title: target.title,
      // A copy keeps the original's look (resume builder R2), and so
      // does the other-language version.
      exportSettings: source.exportSettings,
      ...(target.language ? { language: target.language } : {}),
      ...(target.translationOfId ? { translationOfId: target.translationOfId } : {}),
    },
    select: { id: true },
  });

  if (source.ContactInfo) {
    const c = source.ContactInfo;
    await tx.contactInfo.create({
      data: {
        resumeId: newResume.id,
        firstName: c.firstName,
        lastName: c.lastName,
        headline: c.headline,
        email: c.email,
        phone: c.phone,
        address: c.address,
        url1: c.url1,
        url1Label: c.url1Label,
        url2: c.url2,
        url2Label: c.url2Label,
      },
    });
  }

  for (const section of source.ResumeSections) {
    const newSection = await tx.resumeSection.create({
      data: {
        // Connect (not resumeId) because Prisma forbids mixing a scalar
        // FK with the nested summary create below
        Resume: { connect: { id: newResume.id } },
        sectionTitle: sectionTitle(section.sectionTitle),
        sectionType: section.sectionType,
        // Summary is 1:1 via summaryId, so nest it with the section
        ...(section.summary
          ? { summary: { create: { content: section.summary.content } } }
          : {}),
      },
      select: { id: true },
    });

    if (section.workExperiences.length > 0) {
      await tx.workExperience.createMany({
        data: section.workExperiences.map((w) => ({
          resumeSectionId: newSection.id,
          companyId: w.companyId,
          jobTitleId: w.jobTitleId,
          locationId: w.locationId,
          startDate: w.startDate,
          endDate: w.endDate,
          description: w.description,
        })),
      });
    }

    if (section.educations.length > 0) {
      await tx.education.createMany({
        data: section.educations.map((e) => ({
          resumeSectionId: newSection.id,
          institution: e.institution,
          degree: e.degree,
          fieldOfStudy: e.fieldOfStudy,
          locationId: e.locationId,
          startDate: e.startDate,
          endDate: e.endDate,
          description: e.description,
        })),
      });
    }

    if (section.licenseOrCertifications.length > 0) {
      await tx.licenseOrCertification.createMany({
        data: section.licenseOrCertifications.map((l) => ({
          resumeSectionId: newSection.id,
          title: l.title,
          organization: l.organization,
          issueDate: l.issueDate,
          expirationDate: l.expirationDate,
          credentialUrl: l.credentialUrl,
        })),
      });
    }

    if (section.others.length > 0) {
      await tx.otherSection.createMany({
        data: section.others.map((o) => ({
          resumeSectionId: newSection.id,
          title: o.title,
          content: o.content,
        })),
      });
    }

    // R1 sections; createdAt is copied so the entries keep their order.
    if (section.projects.length > 0) {
      await tx.resumeProject.createMany({
        data: section.projects.map((p) => ({
          resumeSectionId: newSection.id,
          createdAt: p.createdAt,
          name: p.name,
          role: p.role,
          url: p.url,
          startDate: p.startDate,
          endDate: p.endDate,
          description: p.description,
        })),
      });
    }

    if (section.languages.length > 0) {
      await tx.resumeLanguage.createMany({
        data: section.languages.map((l) => ({
          resumeSectionId: newSection.id,
          createdAt: l.createdAt,
          name: l.name,
          level: l.level,
        })),
      });
    }

    if (section.volunteering.length > 0) {
      await tx.resumeVolunteering.createMany({
        data: section.volunteering.map((v) => ({
          resumeSectionId: newSection.id,
          createdAt: v.createdAt,
          organization: v.organization,
          role: v.role,
          startDate: v.startDate,
          endDate: v.endDate,
          description: v.description,
        })),
      });
    }

    if (section.skills.length > 0) {
      await tx.skill.createMany({
        data: section.skills.map((s) => ({
          resumeSectionId: newSection.id,
          tagId: s.tagId,
          category: s.category,
          order: s.order,
        })),
      });
    }
  }

  return newResume;
}
