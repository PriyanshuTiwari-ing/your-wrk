import { About } from "@/components/About";
import { Capabilities } from "@/components/Capabilities";
import { Contact } from "@/components/Contact";
import { Hero } from "@/components/Hero";
import { Journey } from "@/components/Journey";
import { WorkIndex } from "@/components/islands/WorkIndex";
import {
  about,
  capabilities,
  contact,
  getSectionIndices,
  projects,
  showJourney,
  site,
} from "@/data/portfolio";

/** Machine-readable twin of the page: who, what, where, and the proof. Sample projects are excluded. */
function buildJsonLd() {
  const sameAs = [contact.github, contact.linkedin].filter((url): url is string => Boolean(url));
  const works = projects.filter((project) => !project.sample);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Person",
        "@id": `${site.url}/#person`,
        name: site.name,
        jobTitle: site.role,
        description: site.description,
        url: site.url,
        email: `mailto:${contact.email}`,
        address: { "@type": "PostalAddress", addressLocality: site.location.city, addressCountry: "IN" },
        knowsAbout: capabilities.flatMap((capability) => capability.stack),
        worksFor: { "@id": `${site.url}/#studio` },
        ...(sameAs.length > 0 ? { sameAs } : {}),
      },
      {
        "@type": "ProfessionalService",
        "@id": `${site.url}/#studio`,
        name: site.agency.name,
        description: about.paragraphs[2],
        url: site.url,
        email: `mailto:${contact.email}`,
        founder: { "@id": `${site.url}/#person` },
        areaServed: "Worldwide",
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
      ...works.map((project) => ({
        "@type": "CreativeWork",
        name: project.title,
        url: `${site.url}/work/${project.slug}`,
        description: project.outcome,
        dateCreated: project.year,
        creator: { "@id": `${site.url}/#person` },
        keywords: project.tags.join(", "),
      })),
    ],
  };
}

export default function Home() {
  const indices = getSectionIndices();
  const jsonLd = JSON.stringify(buildJsonLd()).replace(/</g, "\\u003c");

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <Hero />
      <WorkIndex projects={projects} index={indices.work} />
      <About index={indices.about} />
      <Capabilities index={indices.capabilities} />
      {showJourney ? <Journey index={indices.journey} /> : null}
      <Contact index={indices.contact} />
    </>
  );
}
