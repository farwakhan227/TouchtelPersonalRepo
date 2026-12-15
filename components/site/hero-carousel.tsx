'use client';

import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Pause,
  Play,
  Zap,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from '@/components/ui/carousel';

type Slide = {
  title: string;
  accent: string;
  eyebrow: string;
  description: string;
  image: string;
  region: string;
  size: [number, number];
  alt: string;
  photo?: boolean;
  fullBanner?: boolean;
  sentence?: boolean;
  action: string;
  href: string;
};

const homeSlides: Slide[] = [
  {
    title: 'PHONE REPAIR',
    accent: 'EXPERTS',
    eyebrow: 'FAST · RELIABLE · AFFORDABLE',
    description:
      'From cracked screens to complex issues, we’ve got you covered.',
    image: 'home-reference.png',
    region: '465 198 559 375',
    size: [1024, 1536],
    alt: 'Technician repairing a smartphone',
    photo: true,
    action: 'Book a Repair',
    href: '/book-a-repair',
  },
  {
    title: 'YOUR NEXT',
    accent: 'SMARTPHONE',
    eyebrow: 'NEW & USED · GREAT CHOICES',
    description:
      'Find your next upgrade. Explore phones from the brands you love.',
    image: 'home-reference.png',
    region: '43 599 91 88',
    size: [1024, 1536],
    alt: 'A selection of smartphones',
    action: 'Explore Phones',
    href: '/?category=Phones#featured',
  },
  {
    title: 'WORK. PLAY.',
    accent: 'UPGRADE.',
    eyebrow: 'LAPTOPS · COMPUTERS · ACCESSORIES',
    description:
      'Get more from your everyday tech. Discover laptops for work and play.',
    image: 'home-reference.png',
    region: '367 1000 126 116',
    size: [1024, 1536],
    alt: 'MacBook laptop with a colourful display',
    action: 'Explore Laptops',
    href: '/?category=Laptops#featured',
  },
];

const repairSlides: Slide[] = [
  {
    title: 'Book Phone, MacBook, Laptop & PC Repair',
    accent: 'in Scarborough',
    eyebrow: 'Fast & Reliable Tech Repair in Scarborough',
    description:
      'Phones • MacBooks • Laptops • Computers • Gaming Consoles. Your tech in expert hands. Screen damage, battery trouble, charging issues, or liquid exposure? Select your device below for a fast diagnostic and upfront repair estimate.',
    image: 'repair-reference.png',
    region: '510 190 649 151',
    size: [1159, 1356],
    alt: 'A smartphone being repaired',
    photo: true,
    sentence: true,
    action: 'Tell Us What Needs Fixing',
    href: '#booking-title',
  },
  {
    title: 'LAPTOP',
    accent: 'REPAIRS',
    eyebrow: 'Back to work. Back to life.',
    description:
      'Screen trouble, battery issues or slow performance? Let’s get it sorted.',
    image: 'home-reference.png',
    region: '367 1000 126 116',
    size: [1024, 1536],
    alt: 'Laptop computer ready for service',
    action: 'Tell Us the Problem',
    href: '#booking-title',
  },
  {
    title: 'YOUR TECH.',
    accent: 'OUR CARE.',
    eyebrow: 'More devices. The same expert care.',
    description:
      'Phones, tablets, computers and more — help for the tech you rely on.',
    image: 'repair-reference.png',
    region: '807 385 270 135',
    size: [1159, 1356],
    alt: 'Phones, tablet and laptop',
    action: 'Choose Your Device',
    href: '#booking-title',
  },
];

export function HeroCarousel({
  variant = 'home',
}: {
  variant?: 'home' | 'repair';
}) {
  const slides = (variant === 'home' ? homeSlides : repairSlides).map(
    (slide, index) =>
      index === 0
        ? slide
        : {
            ...slide,
            fullBanner: true,
            image:
              index === 1 ? 'banner-phones.png' : 'banner-devices.png',
            alt:
              index === 1
                ? 'Premium smartphones on red and white display stands'
                : 'Laptops, phones, tablets and accessories on display',
            ...(variant === 'repair' && index === 1
              ? {
                  title: 'PHONE',
                  accent: 'REPAIRS',
                  eyebrow: 'Your phone. In expert hands.',
                  description:
                    'Screen damage, battery trouble or charging issues? Tell us what needs fixing.',
                }
              : {}),
          },
  );

  const [api, setApi] = useState<CarouselApi>();
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [pageVisible, setPageVisible] = useState(true);

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');

    const update = () => setReduced(media.matches);
    const visibility = () => setPageVisible(!document.hidden);

    update();

    media.addEventListener('change', update);
    document.addEventListener('visibilitychange', visibility);

    return () => {
      media.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  useEffect(() => {
    if (!api) return;

    const select = () => setActive(api.selectedScrollSnap());

    select();
    api.on('select', select);

    return () => {
      api.off('select', select);
    };
  }, [api]);

  useEffect(() => {
    if (!api || paused || hovered || reduced || !pageVisible) return;

    const timer = setInterval(() => api.scrollNext(), 8500);

    return () => clearInterval(timer);
  }, [api, paused, hovered, reduced, pageVisible, active]);

  function go(index: number) {
    setPaused(true);
    api?.scrollTo(index, reduced);
  }

  return (
    <Carousel
      setApi={setApi}
      opts={{
        loop: true,
        duration: reduced ? 0 : 95,
        watchDrag: !reduced,
      }}
      className={`hero-carousel ${variant}-carousel`}
      aria-label={
        variant === 'home' ? 'TouchTel highlights' : 'Repair highlights'
      }
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setPaused(true)}
    >
      <CarouselContent className="hero-track">
        {slides.map((slide, index) => (
          <CarouselItem
            key={slide.title}
            className="hero-slide"
            aria-label={`${index + 1} of ${slides.length}: ${slide.title} ${slide.accent}`}
            aria-hidden={index !== active}
            inert={index !== active}
          >
            <section
              className={`rotating-banner banner-${index} ${
                slide.fullBanner
                  ? 'supplied-banner'
                  : slide.photo
                    ? 'photo-banner'
                    : 'product-banner'
              }`}
            >
              <div className="banner-art">
                {slide.fullBanner ? (
                  <img
                    src={`/assets/${slide.image}`}
                    alt={slide.alt}
                  />
                ) : (
                  <svg
                    viewBox={slide.region}
                    role="img"
                    aria-label={slide.alt}
                    preserveAspectRatio={
                      slide.photo && variant !== 'repair'
                        ? 'xMidYMid slice'
                        : 'xMidYMid meet'
                    }
                  >
                    <defs>
                      <clipPath id={`banner-crop-${variant}-${index}`}>
                        <rect
                          x={Number(slide.region.split(' ')[0])}
                          y={Number(slide.region.split(' ')[1])}
                          width={Number(slide.region.split(' ')[2])}
                          height={Number(slide.region.split(' ')[3])}
                        />
                      </clipPath>
                    </defs>

                    <image
                      href={`/assets/${slide.image}`}
                      width={slide.size[0]}
                      height={slide.size[1]}
                      clipPath={`url(#banner-crop-${variant}-${index})`}
                    />
                  </svg>
                )}
              </div>

              <div className="container banner-layout">
                <div
                  className="banner-copy"
                  key={`${active === index ? 'active' : 'inactive'}-${index}`}
                >
                  <p className="banner-eyebrow">{slide.eyebrow}</p>

                  {index === 0 ? (
                    <h1
                      className={
                        slide.sentence ? 'banner-sentence' : undefined
                      }
                    >
                      {slide.title} <em>{slide.accent}</em>
                    </h1>
                  ) : (
                    <h2>
                      {slide.title} <em>{slide.accent}</em>
                    </h2>
                  )}

                  <p className="banner-description">
                    {slide.description}
                  </p>

                  <a
                    className="button banner-action"
                    href={slide.href}
                  >
                    {slide.action}
                    <ArrowRight size={19} />
                  </a>

                  {variant === 'home' && (
                    <div className="banner-promises">
                      {[
                        [Zap, 'Quick Turnaround'],
                        [ShieldCheck, 'Quality Parts'],
                        [Users, 'Expert Technicians'],
                      ].map(([Icon, text]) => {
                        const I = Icon as typeof Zap;

                        return (
                          <span key={String(text)}>
                            <I size={24} />
                            {String(text)}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </CarouselItem>
        ))}
      </CarouselContent>

      <div className="banner-controls">
        <button
          aria-label="Previous banner"
          onClick={() =>
            go((active - 1 + slides.length) % slides.length)
          }
        >
          <ArrowLeft size={18} />
        </button>

        <div
          className="banner-dots"
          aria-label="Choose a banner"
        >
          {slides.map((slide, index) => (
            <button
              key={slide.title}
              aria-label={`Show banner ${index + 1}: ${slide.title} ${slide.accent}`}
              aria-pressed={active === index}
              onClick={() => go(index)}
            >
              <span />
            </button>
          ))}
        </div>

        <button
          aria-label="Next banner"
          onClick={() => go((active + 1) % slides.length)}
        >
          <ArrowRight size={18} />
        </button>

        {!reduced && (
          <button
            aria-label={paused ? 'Play banners' : 'Pause banners'}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
        )}

        <span
          className="banner-count"
          aria-live={paused ? 'polite' : 'off'}
        >
          {active + 1} / {slides.length}
        </span>
      </div>
    </Carousel>
  );
}