'use client';

import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { voucherHeadline } from '@/lib/vouchers/pricing';
import { useActiveWelcomeVoucher } from './use-active-welcome-voucher';
import './home-hero.css';

type HeroSlide = {
  id: string;
  title: string;
  description: string;
  buttonLabel: string;
  buttonHref: string;
  image: string;
  imageFallback?: string;
  width: number;
  height: number;
  alt: string;
};

// Working copy: revise these fields without changing the hero layout.
// First slide owns the single page H1; remaining slides use H2.
const heroSlides: HeroSlide[] = [
  {
    id: 'phone-repair',
    title: 'Cell Phone, Laptop & Computer Repair in Scarborough',
    description: 'Cracked screens, battery swaps, MacBook and PC fixes — free diagnosis, upfront quotes, and a 90-day repair warranty from Scarborough’s local shop.',
    buttonLabel: 'Book a Repair', buttonHref: '/book-a-repair',
    image: '/assets/hero-repair-devices.webp',
    imageFallback: '/assets/hero-repair-devices.png',
    width: 1448, height: 1086,
    alt: 'Cracked and intact phones, laptop, earbuds and smartwatch ready for repair',
  },
  {
    id: 'upgrades',
    title: 'Expert Laptop & Computer Performance Upgrades',
    description: 'Speed up older computers with fast SSD drives, extra RAM memory, and cooling maintenance on same-day turnarounds.',
    buttonLabel: 'View Repair services', buttonHref: '/services',
    image: '/assets/home-hero-gaming.png', width: 1672, height: 940,
    alt: 'Laptop, gaming consoles, controllers, tablet and accessories',
  },
  {
    id: 'shop',
    title: 'The latest tech. The right price.',
    description: 'New releases, certified used devices, and everyday accessories all tested, all backed by our warranty.',
    buttonLabel: 'Shop Devices', buttonHref: '/shop',
    image: '/assets/home-hero-electronics.png', width: 1672, height: 941,
    alt: 'Smartphones, laptop, tablet, headphones and everyday tech accessories',
  },
  {
    id: 'reviews',
    title: 'Rated 4.8 on Google by 380+ neighbours.',
    description: 'Scarborough’s trusted phone, computer and accessories store for over 15 years — come see why people keep coming back.',
    buttonLabel: 'Read Our Reviews', buttonHref: '#home-reviews',
    image: '/assets/home-hero-accessories.png', width: 1448, height: 1086,
    alt: 'Phone, earbuds, smartwatch, charger and charging cable',
  },
];

export function HomeHero() {
  const welcomeVoucher = useActiveWelcomeVoucher();
  const showWelcomeOffer = Boolean(welcomeVoucher);
  const [active, setActive] = useState(0);
  const [timerVersion, setTimerVersion] = useState(0);
  const [visible, setVisible] = useState(true);
  const [focused, setFocused] = useState(false);
  const [reduced, setReduced] = useState(true);

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => setReduced(media.matches);
    const visibility = () => setVisible(!document.hidden);
    motion(); visibility();
    media.addEventListener('change', motion);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      media.removeEventListener('change', motion);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  useEffect(() => {
    if (!visible || focused || reduced) return;
    const timer = window.setTimeout(() => setActive(index => (index + 1) % heroSlides.length), 5000);
    return () => window.clearTimeout(timer);
  }, [active, timerVersion, visible, focused, reduced]);

  function selectSlide(index: number) {
    setActive(index);
    setTimerVersion(value => value + 1);
  }

  return <section className="home-hero" aria-label="TouchTel highlights" aria-roledescription="carousel"
    onFocusCapture={event => { if (event.target.matches(':focus-visible')) setFocused(true); }}
    onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <svg className="home-hero-waves" viewBox="0 0 1600 650" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <g className="home-hero-wave-back">
        <path d="M-180 480 C180 80 410 710 850 280 S1420 70 1780 240" />
        <path d="M-180 505 C200 100 440 735 875 305 S1440 95 1780 265" />
      </g>
      <g className="home-hero-wave-front">
        <path d="M-180 150 C280 600 650 -80 1080 330 S1470 650 1780 410" />
        <path d="M-180 175 C280 625 680 -55 1110 355 S1500 675 1780 435" />
      </g>
      <g className="home-hero-wave-middle">
        <path d="M-180 580 C330 180 750 670 1110 210 S1530 150 1780 80" />
        <path className="home-hero-wave-accent" d="M-180 605 C330 205 780 695 1140 235 S1560 175 1780 105" />
      </g>
    </svg>
    <div className={`container home-hero-stage${showWelcomeOffer ? ' home-hero-promo-stage' : ''}`}>
      {heroSlides.map((slide, index) => <div key={slide.id}
        className={`home-hero-slide${active === index ? ' is-active' : ''}`}
        role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${heroSlides.length}`}
        aria-hidden={active !== index} inert={active !== index}>
        <div className="home-hero-copy home-hero-sentence">
          {index === 0 ? <h1>{slide.title}</h1> : <h2>{slide.title}</h2>}
          <p className="home-hero-description">{slide.description}</p>
          <div className="home-hero-action"><a href={slide.buttonHref}>{slide.buttonLabel}<ArrowRight size={18} aria-hidden="true" /></a></div>
        </div>
        <div className={`home-hero-product${showWelcomeOffer ? ' hero-promo-composition' : ''}`}>
          {slide.imageFallback ? (
            <picture>
              <source srcSet={slide.image} type="image/webp" />
              <img
                src={slide.imageFallback}
                alt={slide.alt}
                width={slide.width}
                height={slide.height}
                fetchPriority={index === 0 ? 'high' : 'auto'}
                decoding="async"
                loading={index === 0 ? 'eager' : 'lazy'}
              />
            </picture>
          ) : (
            <img
              src={slide.image}
              alt={slide.alt}
              width={slide.width}
              height={slide.height}
              fetchPriority={index === 0 ? 'high' : 'auto'}
              decoding="async"
              loading={index === 0 ? 'eager' : 'lazy'}
            />
          )}
        </div>
      </div>)}
      {showWelcomeOffer && welcomeVoucher ? (
        <div className="home-hero-promo-overlay">
          <div className="home-hero-promo-anchor">
            <button
              type="button"
              className="hero-promo hero-promo-trigger"
              aria-label={`View welcome offer: ${voucherHeadline(welcomeVoucher)}`}
              onClick={() => window.dispatchEvent(new Event('touchtel:welcome-voucher'))}
            >
              <img
                className="hero-promo-asset"
                src="/assets/welcome-offer-promo.png"
                alt={`Welcome Offer – ${welcomeVoucher.percent}% Off your first online order at TouchTel`}
                width={2172}
                height={724}
                decoding="async"
              />
            </button>
          </div>
        </div>
      ) : null}
    </div>
    <div className="home-hero-indicators" role="group" aria-label="Choose a hero slide">
      {heroSlides.map((slide, index) => <button key={slide.id} type="button" aria-label={`Go to slide ${index + 1}`}
        aria-pressed={active === index} onClick={() => selectSlide(index)}><span /></button>)}
    </div>
  </section>;
}
