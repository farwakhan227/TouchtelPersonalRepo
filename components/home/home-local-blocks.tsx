import { ArrowRight } from "lucide-react";
// import { contact } from "@/lib/contact"; // used by commented home-hours-map section below
import "./home-local-blocks.css";

const serviceCards = [
  {
    title: "Phone repair",
    text: "Screens, batteries, charging ports and more — most phones diagnosed the same day.",
    href: "/book-a-repair",
    cta: "Book a phone repair",
  },
  {
    title: "Laptop & MacBook",
    text: "Performance upgrades, liquid damage, keyboards and batteries for everyday work and school.",
    href: "/services",
    cta: "See repair services",
  },
  {
    title: "Used phones & laptops",
    text: "Tested devices with a 30-day warranty on used stock, ready for free local pickup.",
    href: "/shop",
    cta: "Shop devices",
  },
  {
    title: "Tablets & consoles",
    text: "iPad/tablet fixes, gaming console repairs and everyday gadget help under one roof.",
    href: "/services",
    cta: "Explore all services",
  },
] as const;

const quickFaq = [
  {
    q: "Do I need an appointment for a repair?",
    a: "Walk-ins are welcome. Booking online helps us prepare parts and give you a clearer arrival window.",
  },
  {
    q: "Is diagnosis really free?",
    a: "Yes. We diagnose first and quote before any paid repair work starts — no obligation.",
  },
  {
    q: "What does free local pickup mean?",
    a: "It means free in-store pickup at our Scarborough shop for online orders — not a free courier to your door.",
  },
  {
    q: "Which areas do you serve?",
    a: "We’re based in Scarborough and regularly help customers from Agincourt, Malvern, Markham, Pickering and North York.",
  },
] as const;

/** Homepage local SEO / UX blocks: services, service area, FAQ, hours + map. */
export function HomeLocalBlocks() {
  return (
    <div className="home-local-blocks">
      <section className="home-services-overview" aria-labelledby="home-services-title">
        <div className="container">
          <p className="home-local-eyebrow">WHAT WE DO</p>
          <h2 id="home-services-title">Repair, buy and pick up in one Scarborough shop</h2>
          <p className="home-local-lead">
            From cracked screens to certified used devices, TouchTel is built for everyday tech in the east end of the
            GTA.
          </p>
          <div className="home-services-grid">
            {serviceCards.map((card) => (
              <article key={card.title}>
                <h3>{card.title}</h3>
                <p>{card.text}</p>
                <a href={card.href}>
                  {card.cta}
                  <ArrowRight size={16} aria-hidden="true" />
                </a>
              </article>
            ))}
          </div>
          <p className="home-service-area">
            Serving <strong>Scarborough, Agincourt, Malvern, Markham, Pickering</strong> and{" "}
            <strong>North York</strong> — visit us on Steeles Ave E near Markham Rd.
          </p>
        </div>
      </section>

      <section className="home-quick-faq" aria-labelledby="home-faq-title">
        <div className="container home-quick-faq-inner">
          <div>
            <p className="home-local-eyebrow">QUICK ANSWERS</p>
            <h2 id="home-faq-title">Before you visit or book</h2>
            <p className="home-local-lead">Short answers to the questions we hear most often.</p>
            <a className="home-faq-more" href="/about-us#faq">
              More FAQs on About Us
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          </div>
          <div className="home-quick-faq-list">
            {quickFaq.map((item) => (
              <details key={item.q} className="home-faq-item" name="home-quick-faq">
                <summary className="home-faq-trigger">
                  <span className="home-faq-toggle" aria-hidden="true" />
                  <span>{item.q}</span>
                </summary>
                <p className="home-faq-answer">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/*
      <section className="home-hours-map" aria-labelledby="home-hours-title">
        <div className="container home-hours-map-grid">
          <div className="home-hours-copy">
            <p className="home-local-eyebrow">VISIT THE STORE</p>
            <h2 id="home-hours-title">Hours &amp; directions</h2>
            <address>{contact.address}</address>
            <table className="home-hours-table">
              <caption className="sr-only">TouchTel store opening hours</caption>
              <tbody>
                {contact.openingHours.map((row) => (
                  <tr key={row.days}>
                    <th scope="row">{row.days}</th>
                    <td>{row.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="home-hours-note">{contact.holidayHoursNote}</p>
            <div className="home-hours-actions">
              <a className="button" href={contact.phoneHref}>
                Call {contact.phone}
              </a>
              <a className="home-hours-directions" href={contact.mapsUrl} target="_blank" rel="noopener noreferrer">
                Get directions
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
          </div>
          <div className="home-hours-map-frame">
            <iframe
              title={`${contact.businessName} store map`}
              src={"https://maps.google.com/maps?q=" + encodeURIComponent(contact.address) + "&output=embed"}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          </div>
        </div>
      </section>
      */}
    </div>
  );
}
