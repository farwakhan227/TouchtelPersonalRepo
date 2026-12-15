'use client';
import { useEffect, useState } from 'react';
import { ArrowRight, Copy, Gift } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatTorontoDateTime } from '@/lib/admin/calendar-date';
import './welcome-voucher.css';

type WelcomeVoucher = { code: string; percent: number; headline?: string | null; applicability: string; endsAt: string };
const FREQUENCY_KEY = 'touchtel-welcome-popup-shown';

export function WelcomeVoucherPopup() {
  const [voucher, setVoucher] = useState<WelcomeVoucher | null>(null);
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [notice, setNotice] = useState('');
  const [remaining, setRemaining] = useState(0);
  const [celebration, setCelebration] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let offset = 0;
    let current: WelcomeVoucher | null = null;
    let shownThisSession = false;

    async function refresh(manual = false) {
      try {
        const response = await fetch('/api/vouchers/active', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Unavailable');
        const body = await response.json();
        if (controller.signal.aborted) return;
        offset = Number(body.serverTime) - Date.now();
        const live = body.voucher as WelcomeVoucher | null;
        if (live && Date.parse(live.endsAt) > Date.now() + offset) {
          current = live;
          setVoucher(live);
          setRemaining(Math.max(0, Date.parse(live.endsAt) - Date.now() - offset));
          let alreadyShown = shownThisSession;
          try {
            alreadyShown = alreadyShown || sessionStorage.getItem(FREQUENCY_KEY) === '1';
          } catch {
            /* optional */
          }
          if (manual || !alreadyShown) {
            setOpen(true);
            setNotice('');
            setRevealed(false);
            shownThisSession = true;
            try {
              sessionStorage.setItem(FREQUENCY_KEY, '1');
            } catch {
              /* optional */
            }
          }
          return;
        }
        current = null;
        setVoucher(null);
        setRemaining(0);
        setOpen(false);
      } catch {
        if (controller.signal.aborted) return;
        current = null;
        setVoucher(null);
        setRemaining(0);
        setOpen(false);
      }
    }

    void refresh();
    const poll = setInterval(() => refresh(), 15000);
    const tick = setInterval(() => {
      if (!current) return;
      const left = Math.max(0, Date.parse(current.endsAt) - Date.now() - offset);
      setRemaining(left);
      if (!left) setOpen(false);
    }, 1000);

    const reveal = () => {
      void refresh(true);
      setCelebration((previous) => previous + 1);
    };

    window.addEventListener('touchtel:welcome-voucher', reveal);
    return () => {
      controller.abort();
      clearInterval(poll);
      clearInterval(tick);
      window.removeEventListener('touchtel:welcome-voucher', reveal);
    };
  }, []);

  if (!voucher || remaining <= 0) return null;
  const seconds = Math.floor(remaining / 1000);
  const countdown = [
    { value: Math.floor(seconds / 86400), label: 'Days' },
    { value: Math.floor(seconds / 3600) % 24, label: 'Hrs' },
    { value: Math.floor(seconds / 60) % 60, label: 'Mins' },
    { value: seconds % 60, label: 'Secs' },
  ];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="welcome-voucher"
        tabIndex={-1}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
      >
        {revealed && (
          <div key={celebration} className="welcome-voucher-celebration" aria-hidden="true">
            <img src="/assets/welcome-voucher-firework.png" alt="" />
            <img src="/assets/welcome-voucher-firework.png" alt="" />
            {[0, 1, 2, 3, 4, 5].map((piece) => (
              <span key={piece} />
            ))}
          </div>
        )}
        <div className="welcome-voucher-hero">
          <img
            className="welcome-voucher-firework"
            src="/assets/welcome-voucher-firework.png"
            alt=""
            aria-hidden="true"
            width={1280}
            height={1280}
          />
          <img
            className="welcome-voucher-art"
            src="/assets/welcome-voucher-woman-gift.png"
            alt=""
            aria-hidden="true"
            width={1135}
            height={1400}
          />
        </div>
        <div className="welcome-voucher-body">
          <DialogHeader className="welcome-voucher-heading">
            <DialogTitle>
              <span className="welcome-voucher-kicker">Welcome Offer</span>
              <span className="welcome-voucher-discount">
                {voucher.percent}% <span>OFF</span>
              </span>
            </DialogTitle>
            <DialogDescription>
              {revealed ? 'Your next great find comes with a little extra.' : 'Reveal a little something just for you.'}
            </DialogDescription>
          </DialogHeader>
          <div className="welcome-voucher-ticket">
            <span className="welcome-voucher-ticket-label">Your welcome voucher code</span>
            {revealed ? (
              <strong className="welcome-voucher-code">{voucher.code}</strong>
            ) : (
              <button className="welcome-voucher-reveal" type="button" onClick={() => setRevealed(true)}>
                <Gift size={22} aria-hidden="true" />
                Reveal Code
                <ArrowRight size={20} aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="welcome-voucher-rules">
            {voucher.applicability === 'stacking'
              ? 'Includes products already on sale.'
              : voucher.applicability === 'non-sale'
                ? 'Valid only on products without existing discounts.'
                : 'Valid on all products. Cannot be combined with product sale prices.'}
          </p>
          <div className="welcome-voucher-countdown" aria-label="Time remaining">
            <span className="welcome-voucher-timer-label">
              <img
                className="welcome-voucher-clock"
                src="/assets/welcome-voucher-clock.png"
                alt=""
                aria-hidden="true"
                width={1280}
                height={1280}
              />
              Offer expires in
            </span>
            <div className="welcome-voucher-time-parts">
              {countdown.map((part) => (
                <div key={part.label}>
                  <strong>{part.value}</strong>
                  <span>{part.label}</span>
                </div>
              ))}
            </div>
          </div>
          <p className="welcome-voucher-expiry">
            Expires <time dateTime={voucher.endsAt}>{formatTorontoDateTime(voucher.endsAt)}</time>
          </p>
          <div className="welcome-voucher-actions">
            <a className="button welcome-voucher-shop" href="/shop" onClick={() => setOpen(false)}>
              <Gift size={21} aria-hidden="true" />
              Shop Now
              <ArrowRight size={21} aria-hidden="true" />
            </a>
            {revealed && (
              <button
                className="button outline"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(voucher.code);
                    setNotice('Code copied.');
                  } catch {
                    setNotice('Select and copy the code above.');
                  }
                }}
              >
                <Copy size={20} aria-hidden="true" />
                Copy Code
              </button>
            )}
          </div>
          {notice && (
            <p className="welcome-voucher-notice" role="status">
              {notice}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
