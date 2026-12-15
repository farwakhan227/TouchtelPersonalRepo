'use client';

import type { AnchorHTMLAttributes, ReactNode } from 'react';
import {
  trackDirectionsClick,
  trackPhoneClick,
  trackWhatsAppClick,
} from '@/lib/analytics';

type TrackKind = 'phone' | 'whatsapp' | 'directions';

const trackers: Record<TrackKind, (label: string) => void> = {
  phone: trackPhoneClick,
  whatsapp: trackWhatsAppClick,
  directions: trackDirectionsClick,
};

type TrackedLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  track: TrackKind;
  label?: string;
  children: ReactNode;
};

/** Anchor that fires a GA4 conversion/engagement event on click. */
export function TrackedLink({ track, label = track, onClick, children, ...props }: TrackedLinkProps) {
  return (
    <a
      {...props}
      onClick={(event) => {
        trackers[track](label);
        onClick?.(event);
      }}
    >
      {children}
    </a>
  );
}
