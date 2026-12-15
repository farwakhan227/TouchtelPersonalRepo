'use client';

import {useEffect, useState, type ReactNode} from 'react';
import '../home/home-hero.css';
import './internal-page-hero.css';

export function InternalPageHero({eyebrow, title, subtitle, description, images, caption, action, sentence, slideDuration = 6000}: {
  eyebrow: string;
  title: ReactNode;
  subtitle?: ReactNode;
  description: ReactNode;
  images: {src: string; alt: string}[];
  caption?: ReactNode;
  action?: ReactNode;
  sentence?: boolean;
  slideDuration?: number;
}) {
  const [active, setActive] = useState(0);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReducedMotion(media.matches);
    const updateVisibility = () => setVisible(!document.hidden);
    updateMotion();
    updateVisibility();
    media.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateVisibility);
    return () => {
      media.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);

  useEffect(() => {
    if (!visible || reducedMotion) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setActive(index => (index + 1) % images.length);
    }, slideDuration);
    return () => window.clearInterval(timer);
  }, [visible, reducedMotion, images.length, slideDuration]);

  return <section className={`home-hero internal-page-hero${sentence ? ' home-hero-sentence' : ''}`} data-paused={!visible || reducedMotion}>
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
    <div className="container home-hero-stage">
      <div className="home-hero-slide is-active">
        <div className="home-hero-copy">
          <p className="home-hero-eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          {subtitle ? <p className="home-hero-subtitle">{subtitle}</p> : null}
          <p className="home-hero-description">{description}</p>
          {action ? <div className="home-hero-action">{action}</div> : null}
        </div>
        <div className="home-hero-product">
          <div className="internal-page-hero__images">
            {images.map((image, index) => <img key={`${image.src}-${index}`} src={image.src} alt={image.alt}
              width={1448} height={1086} fetchPriority={index === 0 ? 'high' : 'auto'} decoding="async"
              loading={index === 0 ? 'eager' : 'lazy'}
              className={index === active ? 'is-active' : ''} aria-hidden={index !== active} />)}
          </div>
          {caption && <p className="internal-page-hero__caption">{caption}</p>}
        </div>
      </div>
    </div>
  </section>;
}
