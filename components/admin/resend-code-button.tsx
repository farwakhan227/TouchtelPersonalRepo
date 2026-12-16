"use client";

import { useEffect, useState } from "react";

/** Resend button that stays disabled with a countdown until the wait is over. */
export function ResendCodeButton({ waitSeconds }: { waitSeconds: number }) {
  const [left, setLeft] = useState(waitSeconds);

  useEffect(() => {
    if (left <= 0) return;
    const timer = window.setTimeout(() => setLeft((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);

  return (
    <button type="submit" formAction="/api/admin/login/resend" formNoValidate disabled={left > 0} style={left > 0 ? { opacity: 0.6, cursor: "not-allowed" } : undefined}>
      {left > 0 ? `Resend code in ${left}s` : "Resend code"}
    </button>
  );
}
