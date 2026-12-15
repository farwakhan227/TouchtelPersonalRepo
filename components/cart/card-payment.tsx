"use client";

import { useEffect, useRef, useState } from "react";

type StripePaymentElement = {
  mount: (target: HTMLElement) => void;
  unmount: () => void;
};

type StripeElements = {
  create: (type: "payment") => StripePaymentElement;
};

type StripeInstance = {
  elements: (options: { clientSecret: string }) => StripeElements;
  confirmPayment: (options: {
    elements: StripeElements;
    redirect: "if_required";
    confirmParams: { return_url: string };
  }) => Promise<{ error?: { message?: string }; paymentIntent?: { id?: string; status?: string } }>;
};

declare global {
  interface Window {
    Stripe?: (publishableKey: string) => StripeInstance;
  }
}

let stripeScript: Promise<void> | null = null;

function loadStripeScript() {
  if (window.Stripe) return Promise.resolve();
  if (stripeScript) return stripeScript;
  stripeScript = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://js.stripe.com/v3/"]');
    const script = existing ?? document.createElement("script");
    const finish = () => (window.Stripe ? resolve() : reject(new Error("stripe-js")));
    script.addEventListener("load", finish, { once: true });
    script.addEventListener("error", () => reject(new Error("stripe-js")), { once: true });
    if (!existing) {
      script.src = "https://js.stripe.com/v3/";
      script.async = true;
      script.crossOrigin = "anonymous";
      document.head.appendChild(script);
    } else if (window.Stripe) {
      resolve();
    }
  });
  return stripeScript;
}

export function CardPayment({
  publishableKey,
  checkoutBody,
  onPaid,
  onError,
  startPath = "/api/checkout/card",
  confirmPath = "/api/checkout/card/confirm",
  returnPath = "/checkout",
  resetKey,
  prepareLabel = "Continue to card payment",
  payLabel = "Pay with card",
}: {
  publishableKey: string;
  checkoutBody: Record<string, unknown>;
  onPaid: (orderNumber: string, accountUrl?: string, orderId?: string) => void;
  onError: (code: string) => void;
  startPath?: string;
  confirmPath?: string;
  returnPath?: string;
  resetKey?: string;
  prepareLabel?: string;
  payLabel?: string;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const stripeRef = useRef<StripeInstance | null>(null);
  const elementsRef = useRef<StripeElements | null>(null);
  const onErrorRef = useRef(onError);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [paying, setPaying] = useState(false);
  onErrorRef.current = onError;

  useEffect(() => {
    if (resetKey == null) return;
    setClientSecret(null);
    setReady(false);
  }, [resetKey]);

  useEffect(() => {
    if (!clientSecret) return;
    const target = mountRef.current;
    if (!target) return;
    let cancelled = false;
    let payment: StripePaymentElement | null = null;

    loadStripeScript()
      .then(() => {
        if (cancelled || !window.Stripe || !mountRef.current) return;
        const stripeClient = window.Stripe(publishableKey);
        const stripeElements = stripeClient.elements({ clientSecret });
        const element = stripeElements.create("payment");
        element.mount(mountRef.current);
        if (cancelled) {
          element.unmount();
          return;
        }
        payment = element;
        stripeRef.current = stripeClient;
        elementsRef.current = stripeElements;
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setClientSecret(null);
          onErrorRef.current("card-start-failed");
        }
      });

    return () => {
      cancelled = true;
      stripeRef.current = null;
      elementsRef.current = null;
      setReady(false);
      try {
        payment?.unmount();
      } catch {
        /* The element is already gone. */
      }
    };
  }, [clientSecret, publishableKey]);

  async function start() {
    setPaying(true);
    try {
      const response = await fetch(startPath, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(checkoutBody),
      });
      const body = (await response.json().catch(() => null)) as { clientSecret?: string; error?: string } | null;
      if (!response.ok || !body?.clientSecret) {
        onError(body?.error || "card-start-failed");
        setPaying(false);
        return;
      }
      setClientSecret(body.clientSecret);
      setPaying(false);
    } catch {
      onError("card-start-failed");
      setPaying(false);
    }
  }

  async function pay() {
    const stripe = stripeRef.current;
    const elements = elementsRef.current;
    if (!stripe || !elements) return;
    setPaying(true);
    try {
      const result = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: { return_url: `${window.location.origin}${returnPath}` },
      });
      if (result.error || result.paymentIntent?.status !== "succeeded" || !result.paymentIntent.id) {
        onError("card-failed");
        setPaying(false);
        return;
      }
      const response = await fetch(confirmPath, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...checkoutBody, paymentIntentId: result.paymentIntent.id }),
      });
      const body = (await response.json().catch(() => null)) as { orderNumber?: string; accountUrl?: string; orderId?: string; error?: string } | null;
      if (!response.ok || !body?.orderNumber) {
        onError(body?.error || "card-unconfirmed");
        setPaying(false);
        return;
      }
      onPaid(body.orderNumber, body.accountUrl, body.orderId);
    } catch {
      onError("card-failed");
      setPaying(false);
    }
  }

  return (
    <div className="card-payment">
      <p className="commerce-muted">Card details are entered in Stripe test checkout and are not stored here.</p>
      {clientSecret ? <div ref={mountRef} id="card-payment-element" /> : null}
      {ready ? (
        <button className="button" type="button" onClick={pay} disabled={paying}>{paying ? "Confirming payment…" : payLabel}</button>
      ) : (
        <button className="button" type="button" onClick={start} disabled={paying || Boolean(clientSecret)}>{paying || clientSecret ? "Preparing card payment…" : prepareLabel}</button>
      )}
    </div>
  );
}
