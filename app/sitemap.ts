import type { MetadataRoute } from "next";
import { site } from "@/data/portfolio";
import { getPublishedCaseStudies } from "@/server/services/public-content";

/** Built from the same content as the pages, so a new project appears here with no extra step. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const projects = await getPublishedCaseStudies();
  // No lastModified: the content has no modification dates and none are invented.
  return [
    { url: site.url, changeFrequency: "monthly", priority: 1 },
    ...projects.map((project) => ({
      url: `${site.url}/work/${project.slug}`,
      changeFrequency: "yearly" as const,
      priority: 0.7,
    })),
  ];
}
