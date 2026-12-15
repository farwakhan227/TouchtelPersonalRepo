'use client';

import { voucherHeadline } from '@/lib/vouchers/pricing';
import { useActiveWelcomeVoucher } from './use-active-welcome-voucher';
import './home-local-blocks.css';

/** Home discount section: one dynamic line on the left, terms and reveal button on the right. Shown only when a voucher is live. */
export function WelcomeOfferStrip() {
  const voucher = useActiveWelcomeVoucher();
  if (!voucher) return null;

  return (
    <section className="welcome-offer-strip" aria-label="Welcome discount">
      <div className="container welcome-offer-strip-inner">
        <h2 className="welcome-offer-line">{voucherHeadline(voucher)}</h2>
        <div className="welcome-offer-terms">
          <h3>Terms &amp; Conditions</h3>
          <p>
            One-time offer for new customers. Valid on eligible products only; cannot be combined with other offers.
            Repairs excluded.
          </p>
          <button
            type="button"
            className="welcome-offer-open"
            onClick={() => window.dispatchEvent(new Event('touchtel:welcome-voucher'))}
          >
            REVEAL MY DISCOUNT
          </button>
        </div>
      </div>
    </section>
  );
}
