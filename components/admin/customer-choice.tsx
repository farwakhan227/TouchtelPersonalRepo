"use client";

import { useEffect, useState } from "react";

export type CustomerMode = "walk-in" | "existing" | "new";

type CustomerResult = { id: string; name: string; phone: string | null; email: string | null };

export function CustomerChoice({
  mode,
  onMode,
  selectedId,
  onSelect,
  name,
  phone,
  email,
  onName,
  onPhone,
  onEmail,
  phoneRequired = false,
  nameRequired = false,
  walkInDetails = true,
  saveCustomer = true,
  onSaveCustomer,
}: {
  mode: CustomerMode;
  onMode: (mode: CustomerMode) => void;
  selectedId: string;
  onSelect: (customer: CustomerResult | null) => void;
  name: string;
  phone: string;
  email: string;
  onName: (value: string) => void;
  onPhone: (value: string) => void;
  onEmail: (value: string) => void;
  phoneRequired?: boolean;
  nameRequired?: boolean;
  walkInDetails?: boolean;
  saveCustomer?: boolean;
  onSaveCustomer?: (value: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CustomerResult[]>([]);
  const [searching, setSearching] = useState(false);

  function handleSelect(customer: CustomerResult) {
    setResults([]);
    setQuery("");
    setSearching(false);
    onSelect(customer);
  }

  useEffect(() => {
    if (mode !== "existing") return;
    const term = query.trim();
    if (term.length < 1) {
      setResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      fetch(`/api/admin/customers?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        .then(async (response) => {
          const body = (await response.json().catch(() => null)) as { customers?: CustomerResult[]; message?: string } | null;
          if (!response.ok) throw new Error(body?.message || "Customer search failed.");
          setResults(body?.customers ?? []);
        })
        .catch((error: Error) => {
          if (error.name === "AbortError") return;
          setResults([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mode, query]);

  return (
    <fieldset className="in-store-customer">
      <legend>Customer</legend>
      <div className="in-store-payments">
        {(["walk-in", "existing", "new"] as const).map((value) => (
          <label key={value}>
            <input type="radio" name="customer-mode-choice" checked={mode === value} onChange={() => onMode(value)} />
            {value === "walk-in" ? "Walk-in / no customer" : value === "existing" ? "Existing customer" : "New customer"}
          </label>
        ))}
      </div>
      {mode === "walk-in" && !walkInDetails ? null : mode === "existing" ? (
        <>
          <label>Search customers
            <input type="text" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, phone, or email" autoComplete="off" />
          </label>
          {searching ? <p>Searching…</p> : null}
          {selectedId && name ? <div className="customer-selected" role="status"><small>Selected customer</small><strong>{name}</strong><span>{[phone, email].filter(Boolean).join(" · ")}</span></div> : null}
          {results.length ? (
            <ul className="in-store-results">
              {results.map((customer) => {
                const selected = selectedId === customer.id;
                return (
                  <li key={customer.id}>
                    <button className="customer-result" type="button" aria-pressed={selected} onClick={() => handleSelect(customer)}>
                      <strong>{customer.name}</strong>
                      <small>{[customer.phone, customer.email].filter(Boolean).join(" · ") || "No phone or email"}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : query.trim() && !searching ? <p>No customers found.</p> : null}
        </>
      ) : (
        <>
          <div className="admin-form-grid">
            <label>Name <input value={name} onChange={(event) => onName(event.target.value)} maxLength={120} required={nameRequired || mode === "new"} placeholder={nameRequired || mode === "new" ? "Required" : "Optional"} autoComplete="name" /></label>
            <label>Phone <input type="tel" value={phone} onChange={(event) => onPhone(event.target.value)} maxLength={40} required={phoneRequired} placeholder={phoneRequired ? "Required" : "Optional"} inputMode="tel" autoComplete="tel" /></label>
            <label>Email <input type="email" value={email} onChange={(event) => onEmail(event.target.value)} maxLength={180} placeholder="Optional" inputMode="email" autoComplete="email" /></label>
          </div>
          {mode === "new" && onSaveCustomer ? (
            <label className="admin-check">
              <input type="checkbox" checked={saveCustomer} onChange={(event) => onSaveCustomer(event.target.checked)} />
              Save this customer to Customers.
            </label>
          ) : null}
        </>
      )}
    </fieldset>
  );
}
