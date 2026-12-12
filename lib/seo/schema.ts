import { about, capabilities, contact, site, type Project } from "@/data/portfolio";

/** Stable node ids. Absolute, so a node in one script can be referenced from another. */
export const ids = {
  org: `${site.url}/#org`,
  website: `${site.url}/#website`,
  person: `${site.url}/#person`,
} as const;

/**
 * Site-wide graph for the root layout: Organization + WebSite, linked by @id,
 * plus the founder. Every value comes from data/portfolio.ts.
 */
export function siteGraph() {
  const sameAs = [contact.github, contact.linkedin].filter((url): url is string => Boolean(url));

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": ids.org,
        name: site.agency.name,
        description: about.paragraphs[2],
        url: site.url,
        email: contact.email,
        founder: { "@id": ids.person },
        knowsAbout: capabilities.map((capability) => capability.title),
        makesOffer: capabilities.map((capability) => ({
          "@type": "Offer",
          itemOffered: {
            "@type": "Service",
            name: capability.title,
            description: capability.deliverables.join("; "),
          },
        })),
      },
      {
        "@type": "WebSite",
        "@id": ids.website,
        url: site.url,
        name: site.name,
        description: site.description,
        inLanguage: "en",
        publisher: { "@id": ids.org },
      },
      {
        "@type": "Person",
        "@id": ids.person,
        name: site.name,
        jobTitle: site.role,
        description: site.description,
        url: site.url,
        email: contact.email,
        address: { "@type": "PostalAddress", addressLocality: site.location.city, addressCountry: "IN" },
        knowsAbout: capabilities.flatMap((capability) => capability.stack),
        worksFor: { "@id": ids.org },
        ...(sameAs.length > 0 ? { sameAs } : {}),
      },
    ],
  };
}

/**
 * CreativeWork for a project page. Placeholder (`sample`) projects return null:
 * their copy and figures are not real yet (CONTENT_BRIEF.md: excluded from JSON-LD).
 */
export function projectSchema(project: Project) {
  if (project.sample) return null;

  const url = `${site.url}/work/${project.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    "@id": `${url}#work`,
    name: project.title,
    url,
    description: project.outcome,
    dateCreated: project.year,
    keywords: project.tags.join(", "),
    creator: { "@id": ids.org },
    isPartOf: { "@id": ids.website },
  };
}
