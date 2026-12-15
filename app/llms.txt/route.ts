import { listPublicCategories } from "@/lib/server/catalog/categories";
import { listPublishedBlogPosts } from "@/lib/server/blog/posts";
import { repairServices } from "@/lib/services/catalog";
import { contact } from "@/lib/contact";
import { absoluteSeoUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** Plain-text summary for AI assistants and crawlers. See https://llmstxt.org */
export async function GET() {
  const [categories, posts] = await Promise.all([
    listPublicCategories().catch(() => []),
    listPublishedBlogPosts().catch(() => []),
  ]);

  const hours = contact.openingHours.map((row) => `${row.days}: ${row.hours}`).join("; ");

  const lines: string[] = [
    `# ${contact.businessName}`,
    "",
    `> Cell phone, tablet, laptop and computer repair shop in Scarborough, Ontario, with ${contact.yearsInBusiness} years in business. Also sells new and used phones, computers, and accessories.`,
    "",
    `TouchTel – Fix Your Phone is a local repair shop at ${contact.address}. Call ${contact.phone}, email ${contact.email}, or message on WhatsApp. Store hours: ${hours}. ${contact.holidayHoursNote}`,
    "",
    "Repairs are quoted before work starts. Prices and turnaround depend on the device model, condition, and parts availability.",
    "",
    "## Repair services",
    "",
    ...repairServices.map(
      (service) => `- [${service.title}](${absoluteSeoUrl("/services")}): ${service.description}`,
    ),
    `- [Book a repair](${absoluteSeoUrl("/book-a-repair")}): Start a repair booking online.`,
    "",
    "## Shop",
    "",
    `- [Shop](${absoluteSeoUrl("/shop")}): Phones, computers, and accessories.`,
    ...(categories.length
      ? [`- Product categories: ${categories.map((category) => category.name).join(", ")}`]
      : []),
    "",
    "## Key pages",
    "",
    `- [Home](${absoluteSeoUrl("/")}): Overview of the store and services.`,
    `- [Services](${absoluteSeoUrl("/services")}): Phone, tablet, laptop, desktop, console, and gadget repair.`,
    `- [About us](${absoluteSeoUrl("/about-us")}): Who we are and how we work.`,
    `- [Contact and hours](${absoluteSeoUrl("/contact-us")}): Address, phone, and store hours.`,
    `- [Track a repair](${absoluteSeoUrl("/track")}): Check the status of an existing repair.`,
    "",
    "## Blog",
    "",
    ...(posts.length
      ? posts.map(
          (post) =>
            `- [${post.title}](${absoluteSeoUrl(`/blog/${post.slug}`)})${post.excerpt ? `: ${post.excerpt}` : ""}`,
        )
      : [`- [Blog](${absoluteSeoUrl("/blog")}): Repair tips and news from TouchTel.`]),
    "",
    "## Optional",
    "",
    `- [Sitemap](${absoluteSeoUrl("/sitemap.xml")}): All public pages.`,
    `- [Google Business Profile](${contact.googleBusinessUrl}): Reviews, photos, and directions.`,
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=3600",
    },
  });
}
