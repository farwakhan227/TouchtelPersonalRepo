'use client';
import { Children, useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from '@/components/ui/carousel';
import './category-carousel.css';

const AUTOPLAY_MS = 5000;

export function CategoryCarousel({ children }: { children: ReactNode }) {
  const items = Children.toArray(children);
  const [api, setApi] = useState<CarouselApi>();
  const [hover, setHover] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [visible, setVisible] = useState(true);
  const [navigation, setNavigation] = useState({ moving: false, previous: false, next: false });

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    const visibility = () => setVisible(!document.hidden);
    update();
    visibility();
    media.addEventListener('change', update);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      media.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  useEffect(() => {
    if (!api) return;
    const update = () => {
      setNavigation({
        moving: api.scrollSnapList().length > 1,
        previous: api.canScrollPrev(),
        next: api.canScrollNext(),
      });
    };
    const down = () => setDragging(true);
    const up = () => {
      setDragging(false);
      update();
    };
    update();
    api.on('reInit', update).on('select', update).on('settle', update).on('pointerDown', down).on('pointerUp', up);
    return () => {
      api.off('reInit', update).off('select', update).off('settle', update).off('pointerDown', down).off('pointerUp', up);
    };
  }, [api]);

  useEffect(() => {
    // Advance even when prefers-reduced-motion is on; duration above stays 0 so the jump is instant.
    if (!api || items.length < 2 || hover || keyboardFocus || dragging || !visible) return;

    const advance = () => {
      if (api.canScrollNext()) api.scrollNext();
      else api.scrollTo(0);
    };

    const timer = window.setInterval(advance, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [api, items.length, hover, keyboardFocus, dragging, visible]);

  const navigate = (direction: 'previous' | 'next') => {
    setKeyboardFocus(false);
    if (direction === 'previous') {
      if (api?.canScrollPrev()) api.scrollPrev(reduced);
      else api?.scrollTo(api.scrollSnapList().length - 1, reduced);
    } else if (api?.canScrollNext()) {
      api.scrollNext(reduced);
    } else {
      api?.scrollTo(0, reduced);
    }
  };

  if (items.length === 0) return null;

  return (
    <Carousel
      className="category-carousel"
      aria-label="Device category slider"
      setApi={setApi}
      opts={{ loop: true, align: 'start', duration: reduced ? 0 : 35, watchDrag: true }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onPointerDownCapture={() => setKeyboardFocus(false)}
      onFocusCapture={(event) => setKeyboardFocus(event.target.matches(':focus-visible'))}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocus(false);
      }}
      onKeyDownCapture={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          navigate(event.key === 'ArrowLeft' ? 'previous' : 'next');
        }
      }}
    >
      <CarouselContent className="category-rail">
        {items.map((item, index) => (
          <CarouselItem key={index} className="category-slide" aria-label={`${index + 1} of ${items.length}`}>
            {item}
          </CarouselItem>
        ))}
      </CarouselContent>
      {(navigation.moving || items.length > 1) && (
        <>
          <button
            type="button"
            className="category-nav category-nav-prev"
            aria-label="Previous categories"
            onClick={() => navigate('previous')}
          >
            <ArrowLeft size={17} />
          </button>
          <button
            type="button"
            className="category-nav category-nav-next"
            aria-label="Next categories"
            onClick={() => navigate('next')}
          >
            <ArrowRight size={17} />
          </button>
        </>
      )}
    </Carousel>
  );
}
