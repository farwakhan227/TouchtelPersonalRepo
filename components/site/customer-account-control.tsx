"use client";

import { useEffect, useState } from "react";

type SessionCustomer = { name: string };

export function CustomerAccountControl() {
  const [customer, setCustomer] = useState<SessionCustomer | null | undefined>(undefined);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/customer/session", { cache: "no-store" })
      .then((response) => response.json() as Promise<{ customer?: SessionCustomer | null }>)
      .then((body) => {
        if (active) setCustomer(body.customer ?? null);
      })
      .catch(() => {
        if (active) setCustomer(null);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!customer) return <a href="/login">Login / Account</a>;

  const label = customer.name.trim().split(" ")[0] || "Account";
  return (
    <div className="account-control">
      <button type="button" aria-expanded={open} aria-controls="customer-account-menu" onClick={() => setOpen((value) => !value)}>
        {label}
      </button>
      {open ? (
        <div id="customer-account-menu" className="account-menu">
          <a href="/account">My Account</a>
          <a href="/account/orders">My Orders</a>
          <a href="/account/settings">Settings</a>
          <form action="/api/customer/logout" method="post">
            <button type="submit">Logout</button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
