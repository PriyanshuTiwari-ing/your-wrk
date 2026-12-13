/**
 * Content model. Every string here comes from CONTENT_BRIEF.md: edit the
 * brief first, then mirror it here.
 *
 * Fields marked [SLOT] are placeholders awaiting real content. Each one is
 * listed in WALKTHROUGH.md. Empty optional URLs (`null`) hide their UI
 * instead of rendering dead links.
 */

export type Url = string | null;

export type Metric = {
  label: string;
  before: string | null;
  after: string;
};

export type ProjectVisual = "storefront" | "dashboard" | "pipeline";

export type Project = {
  slug: string;
  title: string;
  domain: string;
  year: string;
  /** One-line outcome shown on the index row. */
  outcome: string;
  client: string;
  role: string;
  /** [SLOT] true = placeholder case study: shows a "Sample" tag, excluded from JSON-LD. */
  sample: boolean;
  context: string;
  architecture: string;
  result: string;
  metrics: Metric[];
  tags: string[];
  links: { live: Url; repo: Url; demo: Url };
  /** Diagrammatic SVG used until a real capture exists. */
  visual: ProjectVisual;
  /** Optional real capture in /public/work/<slug>/ (16:10). Takes precedence over `visual`. */
  cover: { src: string; alt: string } | null;
};

export type Capability = {
  title: string;
  deliverables: string[];
  /** [SLOT] confirm the weekly stack. */
  stack: string[];
};

export type Principle = { title: string; body: string };

export type Milestone = {
  period: string;
  venture: string;
  role: string;
  focus: string;
  milestone: string;
};

export type Channel = { label: string; href: string; display: string };

/* ------------------------------------------------------------------ */

export const site = {
  name: "Priyanshu Tiwari",
  role: "Design engineer",
  url: "https://savriol.com", // [SLOT] final production domain
  title: "Priyanshu Tiwari — Design engineer, Delhi NCR",
  description:
    "Web interfaces, full-stack systems and practical AI automation. Founder of Savriol, a small senior web studio launching soon.",
  location: {
    city: "Delhi NCR",
    country: "India",
    label: "Delhi NCR, India · IST (UTC+5:30)",
    timeZone: "Asia/Kolkata",
    zoneLabel: "IST",
  },
  agency: {
    name: "Savriol",
    status: "Launching soon",
  },
  availability: "Taking select projects",
} as const;

export const contact = {
  email: "hello@savriol.com", // [SLOT] placeholder address
  calUrl: null as Url, // [SLOT] Cal.com booking link
  github: null as Url, // [SLOT]
  linkedin: null as Url, // [SLOT]
  whatsapp: null as Url, // [SLOT] optional
  replySla: "I reply within one business day, IST.", // [SLOT] confirm
};

/** Booking CTA falls back to email while no Cal.com link exists. */
export const bookingHref =
  contact.calUrl ?? `mailto:${contact.email}?subject=${encodeURIComponent("Scoping call")}`;

export const nav = [
  { label: "Work", href: "#work" },
  { label: "Capabilities", href: "#capabilities" },
  { label: "About", href: "#about" },
  { label: "Contact", href: "#contact" },
] as const;

/* ------------------------------------------------------------------ */
/* 01 · Hero                                                          */
/* ------------------------------------------------------------------ */

export const hero = {
  headline: "Fast, clear web products you can own.",
  meta: ["Delhi NCR, India · IST (UTC+5:30)", "Design engineer · Founder, Savriol"],
  positioning:
    "I design and build web interfaces, full-stack systems and practical AI automation for teams that need a fast site and a codebase they can run without me. Savriol, launching soon, brings the same standard with a small senior team.",
  primaryCta: "Book a scoping call",
  secondaryCta: "Read selected work",
  focus: ["Interfaces & motion", "Full-stack systems", "AI automation", "Design systems & brand"],
};

/* ------------------------------------------------------------------ */
/* 02 · Selected work                                                 */
/* ------------------------------------------------------------------ */

export const workSection = {
  label: "Selected work",
  heading: "Selected work",
  anchor: "Three builds, each tied to one bottleneck and one measurable result.",
};

export const projects: Project[] = [
  {
    slug: "editorial-storefront",
    title: "Editorial storefront rebuild",
    domain: "Frontend & Motion",
    year: "2026",
    outcome:
      "Template theme replaced with a static-first storefront; product pages load in under a second.",
    client: "Independent apparel label",
    role: "Design and front-end engineering",
    sample: true,
    context:
      "The brand ran on a theme with 14 third-party scripts. Product pages took over four seconds to show the first image on mid-range Android phones, and every layout change needed a theme developer.",
    architecture:
      "Rebuilt the storefront on Next.js with static product pages revalidated by inventory webhooks. Motion runs on transform and opacity from one shared scroll loop. Trade-off: two rarely used marketing widgets were dropped to keep the main thread clear.",
    result:
      "Largest Contentful Paint fell from 4.2s to 1.1s on a throttled mid-range profile. The team now edits collections in the CMS without a developer.",
    metrics: [
      { label: "LCP", before: "4.2s", after: "1.1s" },
      { label: "Third-party scripts", before: "14", after: "3" },
    ],
    tags: ["Next.js", "TypeScript", "Tailwind CSS", "Motion", "Headless CMS"],
    links: { live: null, repo: null, demo: null },
    visual: "storefront",
    cover: null,
  },
  {
    slug: "operations-dashboard",
    title: "Operations dashboard and API",
    domain: "Full-Stack & Systems",
    year: "2026",
    outcome: "Four shared spreadsheets moved into one typed dashboard with role-based access.",
    client: "Regional logistics operator",
    role: "Full-stack engineering",
    sample: true,
    context:
      "A logistics team tracked 600 weekly shipments across four shared spreadsheets. Edits collided, and nobody could tell which row was current.",
    architecture:
      "Postgres schema with row-level security, a typed API layer, and a server-rendered dashboard with optimistic updates. Trade-off: one Postgres database instead of a separate queue service, to keep hosting to one bill and one failure point.",
    result:
      "Weekly reconciliation went from about six hours to under one. Every change now has an author and a timestamp.",
    metrics: [
      { label: "Reconciliation", before: "6h", after: "<1h" },
      { label: "Sources of truth", before: "4", after: "1" },
    ],
    tags: ["Next.js", "Postgres", "Supabase", "Drizzle ORM", "Zod"],
    links: { live: null, repo: null, demo: null },
    visual: "dashboard",
    cover: null,
  },
  {
    slug: "support-triage-agent",
    title: "Support inbox triage agent",
    domain: "AI & Automation",
    year: "2026",
    outcome: "Incoming tickets classified, routed and drafted before a person opens them.",
    client: "B2B software support team",
    role: "AI engineering",
    sample: true,
    context:
      "A five-person support team spent the first hour of each day sorting more than 200 overnight emails by hand.",
    architecture:
      "An LLM classifier with structured output routes each ticket and drafts a reply grounded in the help center. Low-confidence tickets go straight to a person. Trade-off: nothing sends automatically; every draft is reviewed, which keeps accuracy visible and mistakes cheap.",
    result:
      "First response time dropped from five hours to 40 minutes. Seven in ten drafts go out with light edits.",
    metrics: [
      { label: "First response", before: "5h", after: "40m" },
      { label: "Drafts sent with light edits", before: null, after: "70%" },
    ],
    tags: ["Vercel AI SDK", "TypeScript", "Postgres", "pgvector", "Inngest"],
    links: { live: null, repo: null, demo: null },
    visual: "pipeline",
    cover: null,
  },
];

/** Case-insensitive: the router matches /work/<slug> that way, and the canonical URL is the lowercase one. */
export function getProject(slug: string) {
  const wanted = slug.toLowerCase();
  return projects.find((project) => project.slug === wanted) ?? null;
}

export function getNextProject(slug: string) {
  const index = projects.findIndex((project) => project.slug === slug);
  const next = projects[(index + 1) % projects.length];
  if (!next) throw new Error("There are no projects");
  return next;
}

export function getProjectIndex(slug: string) {
  return projects.findIndex((project) => project.slug === slug) + 1;
}

/* ------------------------------------------------------------------ */
/* 03 · About                                                         */
/* ------------------------------------------------------------------ */

export const about = {
  label: "Philosophy",
  heading: "Built like software, not a brochure.",
  anchor: "How I work now, and how Savriol will work.",
  paragraphs: [
    "I'm Priyanshu, a design engineer based in Delhi NCR. I work across the whole build: interface, data layer, deployment, and the automation that keeps it running. One person accountable from the first sketch to the last deploy.",
    "Most slow, hard-to-change sites aren't a talent problem. They come from templates nobody questioned and from handoffs where context gets lost between the designer, the developer and whoever inherits the code. I'd rather make fewer things and make them properly.",
    "Savriol is the studio I'm building around that idea, and it launches soon. When a project needs more hands, I bring in senior people I've vetted and worked beside. No junior handoffs: you keep talking to the person writing the code.",
  ],
  principles: [
    {
      title: "Speed is a design material.",
      body: "Load time and input delay shape how a product feels as much as type and colour do. I set budgets before the first component and check them on real devices.",
    },
    {
      title: "Real content drives layout.",
      body: "Layouts start from the actual words, data and images. If content is going to change the design, it should change it early.",
    },
    {
      title: "Code you can own after launch.",
      body: "Typed, documented and built on standard tools, so your team or the next developer can keep shipping without calling me.",
    },
  ] satisfies Principle[],
};

/* ------------------------------------------------------------------ */
/* 04 · Capabilities                                                  */
/* ------------------------------------------------------------------ */

export const capabilitiesSection = {
  label: "Capabilities",
  heading: "What I build, and with what.",
  anchor: "Four areas, each with what you receive and the tools I use every week.",
};

export const capabilities: Capability[] = [
  {
    title: "Frontend & Motion",
    deliverables: [
      "Marketing sites and product interfaces",
      "Motion systems on transform and opacity",
      "Accessible components to WCAG 2.1 AA",
    ],
    stack: ["Next.js", "React", "TypeScript", "Tailwind CSS", "Motion", "Lenis"],
  },
  {
    title: "Full-Stack & Systems",
    deliverables: [
      "Data models and typed APIs",
      "Auth, roles and admin tools",
      "Deployment, caching and monitoring",
    ],
    stack: ["Node.js", "Postgres", "Supabase", "Drizzle ORM", "Vercel"],
  },
  {
    title: "AI & Automation",
    deliverables: [
      "LLM features with structured output",
      "Inbox and document workflows",
      "Evaluation sets before launch",
    ],
    stack: ["Vercel AI SDK", "Claude and OpenAI APIs", "pgvector", "Inngest"],
  },
  {
    title: "Design & Brand",
    deliverables: [
      "Interface design in Figma",
      "Design tokens and type systems",
      "Identity for early-stage products",
    ],
    stack: ["Figma", "Variable fonts", "SVG"],
  },
];

/* ------------------------------------------------------------------ */
/* 05 · Journey — renders only with ≥ 2 milestones                    */
/* ------------------------------------------------------------------ */

export const journeySection = {
  label: "Journey",
  heading: "Where the work comes from.",
  anchor: "Dated milestones, most recent first.",
};

export const milestones: Milestone[] = [
  {
    period: "2026",
    venture: "Savriol",
    role: "Founder",
    focus: "Studio for web interfaces, systems and AI automation",
    milestone: "Accepting first select projects.",
  },
  // [SLOT] Add earlier milestones here, most recent first.
];

/** [SLOT] One grounded personal detail, shown under the About paragraphs once filled. */
export const personalDetail: string | null = null;

/* ------------------------------------------------------------------ */
/* 06 · Proof — omitted until verified quotes exist                   */
/* ------------------------------------------------------------------ */

export type Quote = { quote: string; name: string; role: string; company: string };
export const quotes: Quote[] = [];

/* ------------------------------------------------------------------ */
/* 07 · Contact                                                       */
/* ------------------------------------------------------------------ */

export const contactSection = {
  label: "Contact",
  heading: "Start with a 30\u2011minute call.",
  anchor: "Solo sprints now, Savriol engagements from launch.",
  body: "Tell me what's slow, broken or missing. I'll tell you whether I'm the right fit, what I'd build first, and roughly what it costs. If I'm not the right fit, I'll say so and point you to someone who is.",
};

export const contactForm = {
  leadIn: "Or send the details now.",
  fields: {
    name: "Name",
    email: "Email",
    subject: "Subject (optional)",
    message: "Message",
  },
  submit: "Send message",
  sending: "Sending\u2026",
  success: { title: "Message sent.", body: contact.replySla },
  errors: {
    failed: `Couldn't send that. Email ${contact.email} instead.`,
    rejected: "Something looked off. Wait a moment and try again.",
    rateLimited: "Too many messages. Try again in a few minutes.",
  },
} as const;

/** Copy for the two inquiry emails (CONTENT_BRIEF.md, "Emails"). */
export const emailCopy = {
  client: {
    subject: "Got your message",
    heading: (firstName: string) => `Thanks, ${firstName}.`,
    received: "Your message reached me.",
    next: `I'll read it in full and reply from this address. If it is urgent, email ${contact.email}.`,
    quoteLabel: "What you sent",
    signOff: "Priyanshu Tiwari \u00b7 Savriol",
  },
  founder: {
    subject: (name: string) => `New inquiry: ${name}`,
    openInAdmin: "Open in admin \u2192",
    labels: {
      name: "Name",
      email: "Email",
      company: "Company",
      subject: "Subject",
      projectType: "Project type",
      budget: "Budget",
      timeline: "Timeline",
      message: "Message",
    },
  },
} as const;

export function getChannels(): Channel[] {
  const channels: Array<Channel | null> = [
    { label: "Email", href: `mailto:${contact.email}`, display: contact.email },
    contact.calUrl ? { label: "Cal.com", href: contact.calUrl, display: "Book a call" } : null,
    contact.github ? { label: "GitHub", href: contact.github, display: stripProtocol(contact.github) } : null,
    contact.linkedin
      ? { label: "LinkedIn", href: contact.linkedin, display: stripProtocol(contact.linkedin) }
      : null,
    contact.whatsapp ? { label: "WhatsApp", href: contact.whatsapp, display: "Message" } : null,
  ];
  return channels.filter((channel): channel is Channel => channel !== null);
}

function stripProtocol(url: string) {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

export const footer = {
  copyright: "© 2026 Priyanshu Tiwari · Savriol",
  colophon: "Set in Plus Jakarta Sans, Inter and JetBrains Mono. Built with Next.js.",
};

/* ------------------------------------------------------------------ */
/* Section numbering: computed so hidden sections leave no gaps.      */
/* ------------------------------------------------------------------ */

export const showJourney = milestones.length >= 2;
export const showProof = quotes.length > 0;

export type SectionKey = "work" | "about" | "capabilities" | "journey" | "proof" | "contact";

/** 1-based section numbers. `journey` and `proof` are only present while those sections are shown. */
export function getSectionIndices(): Record<SectionKey, number> {
  const order = [
    "work",
    "about",
    "capabilities",
    ...(showJourney ? ["journey"] : []),
    ...(showProof ? ["proof"] : []),
    "contact",
  ];
  return Object.fromEntries(order.map((key, i) => [key, i + 1])) as Record<SectionKey, number>;
}
