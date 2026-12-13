import { notFound } from "next/navigation";
import { CaseStudyContent } from "@/components/CaseStudyContent";
import { CaseStudyDrawer } from "@/components/islands/CaseStudyDrawer";
import { getCaseStudyBySlug, getPublishedCaseStudies } from "@/server/services/public-content";

export async function generateStaticParams() {
  return (await getPublishedCaseStudies()).map((project) => ({ slug: project.slug }));
}

export default async function InterceptedWorkPage({ params }: PageProps<"/work/[slug]">) {
  const { slug } = await params;
  const project = await getCaseStudyBySlug(slug);
  if (!project) notFound();

  return (
    <CaseStudyDrawer slug={project.slug}>
      <CaseStudyContent project={project} variant="drawer" />
    </CaseStudyDrawer>
  );
}
