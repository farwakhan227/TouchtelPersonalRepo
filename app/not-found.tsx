import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import { contact } from "@/lib/contact";
import { noIndexMetadata } from "@/lib/seo";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Page not found | TouchTel",
  description: "That page doesn’t exist. Head back to TouchTel for phone and laptop repair in Scarborough.",
  ...noIndexMetadata,
};

export default function NotFound() {
  return (
    <>
      <SiteHeader active="Home" />
      <main id="main" className="container" style={{ padding: "64px 0 80px", maxWidth: 720 }}>
        <p className="contact-eyebrow" style={{ color: "#bd0011", fontWeight: 800, letterSpacing: "1.6px", fontSize: 12 }}>
          404
        </p>
        <h1 style={{ fontSize: "clamp(32px,4vw,46px)", fontWeight: 900, letterSpacing: "-1px", margin: "12px 0" }}>
          We couldn’t find that page.
        </h1>
        <p style={{ color: "var(--muted)", lineHeight: 1.7, fontSize: 16, marginBottom: 28 }}>
          The link may be outdated, or the page may have moved. You can keep shopping, book a repair, or call us at{" "}
          <a href={contact.phoneHref} style={{ color: "#bd0011", fontWeight: 700 }}>
            {contact.phone}
          </a>
          .
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          <a className="button" href="/">
            Go to homepage
          </a>
          <a className="button" href="/shop" style={{ background: "#191c20" }}>
            Browse the shop
          </a>
          <a className="button" href="/book-a-repair" style={{ background: "#191c20" }}>
            Book a repair
          </a>
          <a className="button" href="/contact-us" style={{ background: "#191c20" }}>
            Contact us
          </a>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
