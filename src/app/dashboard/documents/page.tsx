import { notFound } from "next/navigation";
import type { Metadata } from "next";
import DocumentsOverview from "@/components/documents/DocumentsOverview";
import { getFeatureFlags } from "@/skillklan/featureFlags";
import { viewerCabinetId } from "@/skillklan/mentorPlans";
import { loadDocumentsOverview, loadTrash } from "@/skillklan/documents/list";
import { getTranslations } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("documents") };
}

// Shared documents (owner 2026-12-02, D119–D126). Switched off in Settings →
// «Функції» — the page is not there for anyone; the documents stay.
async function Documents() {
  if (!(await getFeatureFlags()).documents) notFound();
  const t = await getTranslations("documents");
  const viewer = await viewerCabinetId();
  const overview = viewer === null ? { own: [], students: null } : await loadDocumentsOverview(viewer);
  // «Кошик» (D161): what this person deleted and may still restore.
  const trash = viewer === null ? [] : await loadTrash(viewer);
  return (
    <div className="col-span-3 space-y-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <DocumentsOverview overview={overview} trash={trash} />
    </div>
  );
}

export default Documents;
