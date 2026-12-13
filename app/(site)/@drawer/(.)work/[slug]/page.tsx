import { notFound } from "next/navigation";
import { CaseStudyContent } from "@/components/CaseStudyContent";
import { CaseStudyDrawer } from "@/components/islands/CaseStudyDrawer";
import { getProject, projects } from "@/data/portfolio";

export function generateStaticParams() {
  return projects.map((project) => ({ slug: project.slug }));
}

export default async function InterceptedWorkPage({ params }: PageProps<"/work/[slug]">) {
  const { slug } = await params;
  const project = getProject(slug);
  if (!project) notFound();

  return (
    <CaseStudyDrawer slug={project.slug}>
      <CaseStudyContent project={project} variant="drawer" />
    </CaseStudyDrawer>
  );
}
