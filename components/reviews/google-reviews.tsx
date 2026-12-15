"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ArrowLeft, ArrowRight, Star } from "lucide-react";
import { googleBusinessSummary, googleReviews, type GoogleReview } from "@/lib/reviews/google-reviews";
import AutoScroll from "embla-carousel-auto-scroll";
import "./google-reviews.css";

function Stars({ rating }: { rating: number }) {
  return <span className="ttr-stars" role="img" aria-label={`${rating} out of 5 stars`}>
    {Array.from({ length: 5 }, (_, index) => <span className="ttr-star" key={index} aria-hidden="true">
      <Star size={22} />
      <span style={{ width: `${Math.max(0, Math.min(1, rating - index)) * 100}%` }}><Star size={22} fill="currentColor" /></span>
    </span>)}
  </span>;
}

function ReviewCard({ name, rating, review, relativeDate }: GoogleReview) {
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);
  const id = useId();
  useEffect(() => {
    const element = textRef.current;
    if (!element || expanded) return;
    const measure = () => setOverflow(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [review, expanded]);
  return <article className="ttr-card">
    <header className="ttr-person">
      <span className="ttr-avatar" aria-hidden="true">{name.trim().slice(0, 1).toUpperCase()}</span>
      <div className="ttr-person-details"><strong>{name}</strong><span className="ttr-date">{relativeDate}</span></div>
      <span className="ttr-source" aria-label="Google review">G</span>
    </header>
    <Stars rating={rating} />
    <div className={`ttr-copy${expanded ? " ttr-copy-expanded" : ""}`}>
      <p ref={textRef} id={id} className={expanded ? "" : "ttr-clamped"}>{review}</p>
    </div>
    {(overflow || expanded) && <button type="button" className="ttr-read-more" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>{expanded ? "Show less" : "Read more"}</button>}
  </article>;
}

function ReviewsCarousel({ reviews }: { reviews: GoogleReview[] }) {
  const [reduced, setReduced] = useState(true);
  const [position, setPosition] = useState({ index: 0, previous: false, next: false });
  const rootRef = useRef<HTMLDivElement>(null);
  const hovered = useRef(false);
  // Embla loops the unique slides itself; backward moves cards left to right.
  // Hover is handled below, not by the plugin: its own mouseenter/mouseleave pair
  // gets out of step when it restarts while the pointer is already inside.
  // Reduced-motion visitors still see it rotate, at about half speed.
  const autoScroll = useMemo(() => AutoScroll({
    direction: "backward",
    speed: reduced ? 0.3 : 0.65,
    startDelay: 900,
    stopOnInteraction: false,
    stopOnMouseEnter: false,
    stopOnFocusIn: false,
  }), [reduced]);
  const [viewport, api] = useEmblaCarousel({ loop: true, align: "start", duration: reduced ? 0 : 30 }, [autoScroll]);
  // True when a mouse is over the carousel. Touch is ignored so a tap never leaves it paused.
  const isHovered = useCallback(() => {
    if (hovered.current) return true;
    return matchMedia("(hover: hover) and (pointer: fine)").matches && Boolean(rootRef.current?.matches(":hover"));
  }, []);
  const pause = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return;
    hovered.current = true;
    autoScroll.stop();
  };
  const resume = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") return;
    hovered.current = false;
    // The plugin can only be played once Embla has initialised it.
    if (api?.plugins().autoScroll) autoScroll.play();
  };
  const navigate = (direction: "previous" | "next") => {
    if (!api) return;
    // Temporarily restore snap movement, then resume auto-scroll after settling.
    autoScroll.reset();
    if (direction === "previous") api.scrollPrev();
    else api.scrollNext();
  };
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!api) return;
    // The plugin restarts itself after a re-init, a drag, or an arrow click without
    // checking the pointer. Undo that right after it starts while a mouse is over the carousel.
    const keepPaused = () => { window.setTimeout(() => { if (isHovered()) autoScroll.stop(); }, 0); };
    api.on("autoScroll:play", keepPaused);
    keepPaused();
    return () => { api.off("autoScroll:play", keepPaused); };
  }, [api, autoScroll, isHovered]);
  useEffect(() => {
    if (!api) return;
    const update = () => setPosition({ index: api.selectedScrollSnap(), previous: api.canScrollPrev(), next: api.canScrollNext() });
    update();
    api.on("select", update).on("reInit", update);
    return () => { api.off("select", update).off("reInit", update); };
  }, [api]);

  return <div ref={rootRef} className="ttr-carousel" role="region" aria-roledescription="carousel" aria-label="Customer Google reviews" onPointerEnter={pause} onPointerLeave={resume}>
    <div className="ttr-viewport" ref={viewport} tabIndex={0} aria-label="Swipe or use left and right arrow keys to browse reviews"
      onKeyDown={event => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); if (event.key === "ArrowLeft") navigate("previous"); else navigate("next"); } }}>
      <div className="ttr-track">{reviews.map((review, index) => <div className="ttr-slide" key={`${review.name}-${index}`} role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${reviews.length}`}><ReviewCard {...review} /></div>)}</div>
    </div>
    <div className="ttr-controls">
      <span className="ttr-progress">{position.index + 1} / {reviews.length}</span>
      <button type="button" aria-label="Previous reviews" disabled={!position.previous} onClick={() => navigate("previous")}><ArrowLeft size={19} /></button>
      <button type="button" aria-label="Next reviews" disabled={!position.next} onClick={() => navigate("next")}><ArrowRight size={19} /></button>
    </div>
  </div>;
}

export function GoogleReviews() {
  const reviews = googleReviews;
  if (reviews.length === 0) return null;
  const { rating, reviewCount, reviewUrl, name } = googleBusinessSummary;
  return <section className="google-reviews" aria-labelledby="google-reviews-title">
    <h2 id="google-reviews-title">Trusted by 380+ Scarborough Neighbours | {rating.toFixed(1)} on Google</h2>
    <div className="ttr-summary">
      <div className="ttr-summary-details"><div className="ttr-rating"><strong>{rating.toFixed(1)}</strong><Stars rating={rating} /></div><span className="ttr-count">{rating.toFixed(1)} / 5.0 stars based on 380+ verified Google reviews | 15+ years serving Scarborough</span></div>
      <a className="ttr-cta" href={reviewUrl} target="_blank" rel="noopener noreferrer" aria-label={`Review ${name} on Google (opens in a new tab)`}>Review us on Google</a>
    </div>
    <ReviewsCarousel reviews={reviews} />
  </section>;
}
