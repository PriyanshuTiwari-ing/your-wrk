import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaseStudyContent } from "@/components/CaseStudyContent";
import { JsonLd } from "@/components/seo/json-ld";
import { site } from "@/data/portfolio";
import { projectSchema } from "@/lib/seo/schema";
import { getCaseStudyBySlug, getPublishedCaseStudies } from "@/server/services/public-content";

/** The static card in app/opengraph-image.png, shared by every page. */
const SOCIAL_IMAGE = "/opengraph-image.png";

export async function generateStaticParams() {
  return (await getPublishedCaseStudies()).map((project) => ({ slug: project.slug }));
}

export async function generateMetadata({ params }: PageProps<"/work/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const project = await getCaseStudyBySlug(slug);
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
      siteName: site.name,
      locale: "en_IN",
      images: [SOCIAL_IMAGE], // a page-level openGraph replaces the one the layout inherits
    },
    twitter: { card: "summary", title: `${title} · ${site.name}`, description: project.outcome, images: [SOCIAL_IMAGE] },
  };
}

export default async function WorkPage({ params }: PageProps<"/work/[slug]">) {
  const { slug } = await params;
  const project = await getCaseStudyBySlug(slug);
  if (!project) notFound();

  return (
    <>
      <JsonLd data={projectSchema(project)} />
      <div className="mx-auto w-full max-w-[84rem] px-0 sm:px-8 lg:px-12">
        <div className="border-x-0 border-hairline sm:border-x">
          <CaseStudyContent project={project} variant="page" />
        </div>
      </div>
    </>
  );
}
