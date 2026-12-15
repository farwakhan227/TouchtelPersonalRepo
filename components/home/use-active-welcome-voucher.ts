'use client';

import { useEffect, useState } from 'react';

export type ActiveWelcomeVoucher = {
  code: string;
  percent: number;
  headline?: string | null;
  applicability: string;
  endsAt: string;
};

/** `undefined` while loading, `null` when none, otherwise the live welcome voucher. */
export function useActiveWelcomeVoucher() {
  const [voucher, setVoucher] = useState<ActiveWelcomeVoucher | null | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();

    async function refresh() {
      try {
        const response = await fetch('/api/vouchers/active', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Unavailable');
        const body = await response.json();
        if (controller.signal.aborted) return;
        const live = body.voucher as ActiveWelcomeVoucher | null;
        const offset = Number(body.serverTime) - Date.now();
        if (live && Date.parse(live.endsAt) > Date.now() + offset) setVoucher(live);
        else setVoucher(null);
      } catch {
        if (!controller.signal.aborted) setVoucher(null);
      }
    }

    void refresh();
    const poll = window.setInterval(refresh, 15000);
    return () => {
      controller.abort();
      window.clearInterval(poll);
    };
  }, []);

  return voucher;
}
