import type { Metadata } from "next";
import { About } from "@/components/About";
import { Capabilities } from "@/components/Capabilities";
import { Contact } from "@/components/Contact";
import { Hero } from "@/components/Hero";
import { Journey } from "@/components/Journey";
import { WorkIndex } from "@/components/islands/WorkIndex";
import { getSectionIndices, showJourney } from "@/data/portfolio";
import { getPublishedCaseStudies } from "@/server/services/public-content";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export const instant = false

export default async function Home() {
  const indices = getSectionIndices();
  const projects = await getPublishedCaseStudies();

  return (
    <>
      <Hero />
      <WorkIndex projects={projects} index={indices.work} />
      <About index={indices.about} />
      <Capabilities index={indices.capabilities} />
      {showJourney ? <Journey index={indices.journey} /> : null}
      <Contact index={indices.contact} />
    </>
  );
}
