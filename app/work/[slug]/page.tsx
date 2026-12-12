import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaseStudyContent } from "@/components/CaseStudyContent";
import { getProject, projects, site } from "@/data/portfolio";

export function generateStaticParams() {
  return projects.map((project) => ({ slug: project.slug }));
}

export async function generateMetadata({ params }: PageProps<"/work/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const project = getProject(slug);
  if (!project) return {};

  const title = `${project.title} — ${project.domain}`;
  return {
    title,
    description: project.outcome,
    alternates: { canonical: `/work/${project.slug}` },
    openGraph: {
      type: "article",
      title: `${title} · ${site.name}`,
      description: project.outcome,
      url: `/work/${project.slug}`,
    },
  };
}

export default async function WorkPage({ params }: PageProps<"/work/[slug]">) {
  const { slug } = await params;
  const project = getProject(slug);
  if (!project) notFound();

  return (
    <div className="mx-auto w-full max-w-[84rem] px-0 sm:px-8 lg:px-12">
      <div className="border-x-0 border-hairline sm:border-x">
        <CaseStudyContent project={project} variant="page" />
      </div>
    </div>
  );
}
