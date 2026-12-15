import { InternalPageHero } from "@/components/site/internal-page-hero";
import type { Metadata } from "next";
import { ArrowRight, ChevronRight, Clock } from "lucide-react";
import { SiteIcon } from "@/components/site/site-icon";
import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { Toaster } from "@/components/ui/sonner";
import { JsonLd } from "@/components/site/json-ld";
import { TrackedLink } from "@/components/site/tracked-link";
import { contact } from "@/lib/contact";
// import { whatsappHref } from "@/lib/contact"; // used by commented contact-hours section below
import { breadcrumbListJsonLd, electronicsStoreJsonLd } from "@/lib/schema";
import { publicPageMetadata } from "@/lib/seo";
import "./contact.css";

export const metadata: Metadata = publicPageMetadata({
  title: "Contact & Hours | TouchTel Phone Repair Scarborough",
  description:
    "Visit TouchTel at 5641 Steeles Ave E, Scarborough (near Markham Rd). Call (416) 291-9800 or message us on WhatsApp for repairs and stock checks.",
  pathname: "/contact-us",
});

export default function ContactPage() {
  return (
    <>
      <JsonLd data={electronicsStoreJsonLd()} />
      <JsonLd
        data={breadcrumbListJsonLd([
          { name: "Home", path: "/" },
          { name: "Contact", path: "/contact-us" },
        ])}
      />
      <SiteHeader active="Contact Us" />
      <main id="main" className="contact-page">
        <InternalPageHero
          eyebrow="CONTACT TOUCHTEL / FIX YOUR PHONE"
          title={
            <>
              Visit our store
              <br />
              <em>or get in touch.</em>
            </>
          }
          description="Need a device repaired today, or looking to check our current pre-owned inventory? Stop by our location on Steeles Avenue or send us a direct message."
          images={[
            { src: "/assets/secondary-hero-contact.png", alt: "Phone, laptop, smartwatch and earbuds" },
            { src: "/assets/secondary-hero-accessories.png", alt: "Phone, earbuds, smartwatch and charging accessories" },
            { src: "/assets/secondary-hero-headphones.png", alt: "Headphones, earbuds, tablet and phone" },
          ]}
        />
        <div className="container">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <a href="/">Home</a>
            <ChevronRight size={14} />
            <span aria-current="page">Contact Us</span>
          </nav>

          <section className="contact-details" aria-labelledby="contact-title">
            <div className="contact-heading">
              <p className="contact-eyebrow">WE’RE HERE TO HELP</p>
              <h2 id="contact-title">A connection away.</h2>
              <p>Choose the way that works for you.</p>
            </div>
            <div className="contact-grid">
              <article className="contact-card">
                <SiteIcon name="call" />
                <h3>Give us a call</h3>
                <p>Talk through a device issue or ask about your repair.</p>
                <TrackedLink track="phone" label="contact_card" href={contact.phoneHref}>
                  {contact.phone}
                  <ArrowRight size={17} />
                </TrackedLink>
              </article>
              <article className="contact-card">
                <SiteIcon name="email" />
                <h3>Send us an email</h3>
                <p>Share your device model and a little about the problem.</p>
                <a href={"mailto:" + contact.email}>
                  {contact.email}
                  <ArrowRight size={17} />
                </a>
              </article>
              {/*
              <article className="contact-card">
                <SiteIcon name="globe" />
                <h3>Explore our website</h3>
                <p>Discover our services and options for your device.</p>
                <a href={contact.website}>
                  {contact.website.replace(/^https?:\/\//, "")}
                  <ArrowRight size={17} />
                </a>
              </article>
              */}
              <article className="contact-card">
                <Clock aria-hidden="true" />
                <h3>Store hours</h3>
                <p>Walk-ins welcome for repairs, diagnostics, and stock checks.</p>
                <ul className="contact-card-hours">
                  {contact.openingHours.map((row) => (
                    <li key={row.days}>
                      <span>{row.days}</span>
                      <span>{row.hours}</span>
                    </li>
                  ))}
                </ul>
                <p className="contact-card-hours-note">{contact.holidayHoursNote}</p>
              </article>
            </div>
          </section>

          {/*
          <section className="contact-hours" aria-labelledby="hours-title">
            <div className="contact-hours-intro">
              <p className="contact-eyebrow">STORE HOURS</p>
              <h2 id="hours-title">Opening hours</h2>
              <p>Walk-ins welcome for repairs, diagnostics, and stock checks.</p>
            </div>
            <table className="contact-hours-table">
              <caption className="sr-only">TouchTel store opening hours</caption>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Hours</th>
                </tr>
              </thead>
              <tbody>
                {contact.openingHours.map((row) => (
                  <tr key={row.days}>
                    <th scope="row">{row.days}</th>
                    <td>{row.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="contact-hours-note">{contact.holidayHoursNote}</p>
            <TrackedLink
              track="whatsapp"
              label="contact_hours"
              className="contact-hours-whatsapp"
              href={whatsappHref("Hi TouchTel, I’d like to confirm your hours / stock before visiting.")}
              target="_blank"
              rel="noopener noreferrer"
            >
              Message us on WhatsApp
              <ArrowRight size={17} />
            </TrackedLink>
          </section>
          */}

          <section className="contact-location" aria-labelledby="location-title">
            <div className="contact-visit">
              <span className="contact-location-icon">
                <SiteIcon name="location" />
              </span>
              <p className="contact-eyebrow">FIND US</p>
              <h2 id="location-title">
                Let’s talk
                <br />
                in person.
              </h2>
              <h3>Store address</h3>
              <address>{contact.address}</address>
              <TrackedLink track="phone" label="contact_visit" className="button" href={contact.phoneHref}>
                Call our team
                <SiteIcon name="call" size={18} />
              </TrackedLink>
              <TrackedLink
                track="directions"
                label="contact_visit"
                className="contact-directions"
                href={contact.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Get directions <ArrowRight size={17} />
              </TrackedLink>
            </div>
            <div className="contact-map">
              <iframe
                title={`${contact.businessName} store location`}
                src={"https://maps.google.com/maps?q=" + encodeURIComponent(contact.address) + "&output=embed"}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            </div>
          </section>

          <section className="contact-help">
            <div>
              <SiteIcon name="repair" size={29} />
              <h3>Ready to book a repair?</h3>
              <p>Tell us about your device and the issue you’re having.</p>
              <a href="/book-a-repair">
                Book a Repair <ArrowRight size={18} />
              </a>
            </div>
            <div>
              <SiteIcon name="call" size={29} />
              <h3>Following up on a repair?</h3>
              <p>Have your device details ready when you contact our team.</p>
              <a href={contact.phoneHref}>
                Ask for an update <ArrowRight size={18} />
              </a>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
      <Toaster theme="light" position="bottom-right" richColors closeButton />
    </>
  );
}
