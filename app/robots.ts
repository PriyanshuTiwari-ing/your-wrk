import type { MetadataRoute } from "next";
import { site } from "@/data/portfolio";

/**
 * Crawlers that fetch pages for AI search, assistants or model training. Named
 * explicitly so each one can be changed on its own.
 */
const aiCrawlers = [
  "GPTBot", // OpenAI: training
  "OAI-SearchBot", // OpenAI: search
  "ChatGPT-User", // OpenAI: fetches on a user's request
  "ClaudeBot", // Anthropic: training
  "Claude-SearchBot", // Anthropic: search
  "Claude-User", // Anthropic: fetches on a user's request
  "PerplexityBot", // Perplexity: search
  "Perplexity-User", // Perplexity: fetches on a user's request
  "Google-Extended", // Google: Gemini training and grounding
  "Applebot-Extended", // Apple: model training
  "CCBot", // Common Crawl: open datasets
  "Meta-ExternalAgent", // Meta: training
  "Bytespider", // ByteDance
];

// DECISION: AI crawlers are allowed (the default). This site exists to be found
// and described accurately, and it holds no private or paid content. To opt a
// crawler out, move its name from `aiCrawlers` to a rule with `disallow: "/"`.
// robots.txt is a request, not access control.
export default function robots(): MetadataRoute.Robots {
  const open = { allow: "/", disallow: "/api/" };
  return {
    rules: [{ userAgent: "*", ...open }, ...aiCrawlers.map((userAgent) => ({ userAgent, ...open }))],
    sitemap: `${site.url}/sitemap.xml`,
  };
}
