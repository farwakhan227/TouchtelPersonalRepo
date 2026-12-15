'use client';

import { useEffect } from 'react';

// Progressive enhancement: content remains visible without JavaScript or motion.
const targets = [
  '.about-hero-copy', '.about-story', '.about-value', '.about-devices', '.about-cta',
  '.services-hero-copy', '.service-card', '.services-process', '.services-cta',
  '.hero-copy', '.categories .category-slide', '.promotions > article',
  '.featured > .section-heading', '.product-grid > article', '.trust',
  '.accessories', '.booking-hero .container', '.booking-panel',
  '.repair-sidebar > section', '.repair-trust', '.repair-footer .footer-columns',
  '.repair-page .repair-form > fieldset', '.repair-page .repair-form > .form-field',
  '.repair-page .device-details', '.repair-page .choice-card', '.repair-page .brand-card',
  '.repair-page .repair-confidence', '.repair-page .repair-confidence-points > div',
].join(',');

export function PageMotion() {
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const seen = new WeakSet<Element>();
    const running = new Map<Element, Animation>();
    let observer: IntersectionObserver | undefined;
    let mutations: MutationObserver | undefined;

    const cancelAnimations = () => {
      for (const animation of running.values()) animation.cancel();
      running.clear();
    };
    const configure = () => {
      observer?.disconnect();
      mutations?.disconnect();
      cancelAnimations();
      if (preference.matches) return;
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const element = entry.target as HTMLElement;
          observer?.unobserve(element);
          if (seen.has(element)) continue;
          seen.add(element);
          // Never animate a form or section while someone is interacting with it.
          if (element.contains(document.activeElement)) continue;
          const staggered = element.matches('.categories .category-slide, .promotions > article, .product-grid > article, .repair-page .choice-card, .repair-page .brand-card, .repair-page .repair-confidence-points > div');
          const index = staggered ? Array.from(element.parentElement!.children).indexOf(element) : 0;
          const animation = element.animate(
            [{ opacity: 0, translate: '0 20px' }, { opacity: 1, translate: '0 0' }],
            { duration: 560, delay: Math.min(index, 5) * 45, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' },
          );
          running.set(element, animation);
          animation.finished.then(() => running.delete(element)).catch(() => running.delete(element));
        }
      }, { threshold: 0.08 });
      const scan = () => {
        document.querySelectorAll(targets).forEach(element => {
          if (!seen.has(element)) observer?.observe(element);
        });
      };
      scan();
      // New filtered product cards should get the same entrance treatment.
      mutations = new MutationObserver(scan);
      mutations.observe(document.body, { childList: true, subtree: true });
    };
    const onFocus = (event: FocusEvent) => {
      for (const [element, animation] of running) {
        if (element.contains(event.target as Node)) {
          animation.cancel();
          running.delete(element);
        }
      }
    };
    configure();
    preference.addEventListener('change', configure);
    document.addEventListener('focusin', onFocus);
    return () => {
      observer?.disconnect();
      mutations?.disconnect();
      cancelAnimations();
      preference.removeEventListener('change', configure);
      document.removeEventListener('focusin', onFocus);
    };
  }, []);
  return null;
}
