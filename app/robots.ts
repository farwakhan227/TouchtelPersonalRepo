import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { SEO_ORIGIN, isSeoStagingHost } from "@/lib/seo";

/** Private / transactional paths. Applied to every crawler group. */
const PRIVATE_PATHS = [
  "/admin",
  "/admin/",
  "/account",
  "/account/",
  "/api",
  "/api/",
  "/cart",
  "/checkout",
  "/login",
  "/register",
  "/forgot-password",
  "/verify-email",
  "/order-confirmation",
  "/order-confirmation/",
  "/repairs",
  "/repairs/",
];

/**
 * AI search and answer bots. Allowing them lets ChatGPT, Perplexity and Claude
 * find and cite the public pages when people ask about repairs or products.
 */
const AI_SEARCH_BOTS = [
  "OAI-SearchBot", // ChatGPT search results
  "ChatGPT-User", // ChatGPT fetching a page when a user asks about it
  "PerplexityBot", // Perplexity search index
  "Perplexity-User", // Perplexity fetching a page on user request
  "Claude-SearchBot", // Claude search results
  "Claude-User", // Claude fetching a page on user request
];

/** AI model-training crawlers. Set BLOCK_AI_TRAINING to true to opt out. */
const AI_TRAINING_BOTS = [
  "GPTBot", // OpenAI training
  "ClaudeBot", // Anthropic training
  "Google-Extended", // Gemini training (does not affect Google Search or AI Overviews)
  "Applebot-Extended", // Apple Intelligence training
  "CCBot", // Common Crawl (used by many AI datasets)
];
const BLOCK_AI_TRAINING = false;

export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host");

  // Staging must not compete with the main property in Search Console.
  if (isSeoStagingHost(host)) {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  // A crawler-specific group overrides the "*" group, so each group repeats the private paths.
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: PRIVATE_PATHS,
      },
      {
        userAgent: AI_SEARCH_BOTS,
        allow: "/",
        disallow: PRIVATE_PATHS,
      },
      {
        userAgent: AI_TRAINING_BOTS,
        allow: "/",
        disallow: BLOCK_AI_TRAINING ? "/" : PRIVATE_PATHS,
      },
    ],
    sitemap: `${SEO_ORIGIN}/sitemap.xml`,
  };
}
