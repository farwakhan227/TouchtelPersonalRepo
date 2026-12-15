"use client";

import { CustomerChoice, type CustomerMode } from "@/components/admin/customer-choice";
import { SaleCreatedDialog } from "@/components/admin/sale-created-dialog";
import { formatTorontoDate, torontoToday } from "@/lib/admin/calendar-date";
import { cardPaymentTaxInfo } from "@/lib/catalog/tax";
import { formatMoneyAmount, moneyToInput, parseMoney, taxOnSubtotal } from "@/lib/money";
import { saleCompleteBlock, saleContactIssue } from "@/lib/orders/sale-form";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { toast } from "sonner";

type ProductResult = {
  id: string;
  name: string;
  sku: string;
  published: boolean;
  stockQuantity: number;
  trackInventory: boolean;
  unitPriceCents: number;
};

type CartItem = ProductResult & {
  quantity: number;
  /** When checked, default store tax rate is applied to Price × Qty. */
  taxEnabled: boolean;
  unitPriceCents: number;
  taxCents: number;
  priceInput: string;
  totalInput: string;
};

type QuoteLine = {
  id: string;
  unitPriceCents: number;
  lineTotalCents: number;
  taxCents: number;
};

type Quote = {
  taxRate: number;
  discountCents: number;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  lines: QuoteLine[];
};

type Payment = { method: "cash" | "card" | "etransfer"; amountCents: number };
type PriorRow = { orderId: string; amountCents: number };
type PriorPayment = { orderId: string; method: Payment["method"]; amountCents: number };
type OpenSale = {
  id: string;
  orderNumber: string;
  createdAt: string;
  totalCents: number;
  paidCents: number;
  remainingCents: number;
};

function notifySaleError(message: string) {
  if (!message) return;
  toast.dismiss("in-store-sale");
  toast.error(message, { id: "in-store-sale", duration: 6000 });
}

/** This page works in whole cents: stored amounts are in thousandths, so 1 cent = 10 units. */
const CENT = 10;

/** Round to the nearest cent, halves go up (10.125 -> 10.13, 10.124 -> 10.12). */
function roundToCent(units: number) {
  return Math.floor((units + CENT / 2) / CENT) * CENT;
}

/** Typing guard: digits with at most 2 decimals. */
function isCentsDraft(value: string) {
  const text = value.trim();
  return text === "" || /^\d*\.?\d{0,2}$/.test(text);
}

function money(cents: number) {
  return formatMoneyAmount(roundToCent(cents));
}

function when(value: string) {
  return formatTorontoDate(value);
}

function rateLabel(rate: number) {
  return (rate / 100).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

function parseDollars(value: string) {
  return parseMoney(value);
}

function dollars(cents: number) {
  return moneyToInput(roundToCent(cents));
}

/** Select-all checkbox for the Tax column. Shows a dash when only some lines are taxed. */
function TaxAllCheckbox({ checked, mixed, onChange }: { checked: boolean; mixed: boolean; onChange: (next: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label="Apply tax to all products"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

function calcLineTax(unitPriceCents: number, quantity: number, taxRate: number, taxEnabled: boolean) {
  if (!taxEnabled || taxRate < 1) return 0;
  const subtotal = unitPriceCents * quantity;
  if (!Number.isSafeInteger(subtotal)) return 0;
  return roundToCent(taxOnSubtotal(subtotal, taxRate));
}

function withLineMoney(
  item: CartItem,
  patch: Partial<Pick<CartItem, "quantity" | "unitPriceCents" | "taxEnabled">>,
  taxRate: number,
  options?: { syncInputs?: boolean },
): CartItem {
  const next = { ...item, ...patch };
  const subtotal = next.unitPriceCents * next.quantity;
  next.taxCents = calcLineTax(next.unitPriceCents, next.quantity, taxRate, next.taxEnabled);
  if (options?.syncInputs !== false) {
    next.priceInput = dollars(next.unitPriceCents);
    next.totalInput = dollars(subtotal + next.taxCents);
  } else {
    next.totalInput = dollars(subtotal + next.taxCents);
  }
  return next;
}

function CardTaxInfo({ amountCents, taxRate }: { amountCents: number; taxRate: number }) {
  if (amountCents < 1) return null;
  let info: ReturnType<typeof cardPaymentTaxInfo>;
  try { info = cardPaymentTaxInfo(amountCents, taxRate); } catch { return null; }
  return (
    <p className="in-store-card-tax">
      Card amount: {money(info.amountCents)}<br />
      Tax portion: {money(info.taxCents)}<br />
      Pre-tax equivalent: {money(info.preTaxCents)}
    </p>
  );
}

function mergePayments(payments: Payment[]) {
  const totals = new Map<Payment["method"], number>();
  for (const payment of payments) totals.set(payment.method, (totals.get(payment.method) ?? 0) + payment.amountCents);
  return [...totals.entries()].filter(([, amountCents]) => amountCents > 0).map(([method, amountCents]) => ({ method, amountCents }));
}

function allocateTender(tenders: Payment[], saleDue: number, priors: PriorRow[]) {
  let saleLeft = saleDue;
  const saleParts: Payment[] = [];
  const pool = tenders.map((tender) => ({ ...tender }));
  for (const part of pool) {
    if (saleLeft <= 0) break;
    const take = Math.min(part.amountCents, saleLeft);
    if (take > 0) saleParts.push({ method: part.method, amountCents: take });
    part.amountCents -= take;
    saleLeft -= take;
  }
  if (saleLeft > 0) return null;
  const priorPayments: PriorPayment[] = [];
  for (const prior of priors) {
    let need = prior.amountCents;
    for (const part of pool) {
      if (need <= 0) break;
      if (part.amountCents < 1) continue;
      const take = Math.min(part.amountCents, need);
      priorPayments.push({ orderId: prior.orderId, method: part.method, amountCents: take });
      part.amountCents -= take;
      need -= take;
    }
    if (need > 0) return null;
  }
  if (pool.some((part) => part.amountCents > 0)) return null;
  return { salePayments: mergePayments(saleParts), priorPayments };
}

export function InStoreSale() {
  const saleKey = useRef(crypto.randomUUID());
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductResult[]>([]);
  const [saleCard, setSaleCard] = useState<HTMLElement | null>(null);
  const [saleHeight, setSaleHeight] = useState(0);
  useEffect(() => {
    const card = saleCard;
    if (!card || typeof ResizeObserver === "undefined") return;
    setSaleHeight(Math.round(card.getBoundingClientRect().height));
    const observer = new ResizeObserver(() => setSaleHeight(Math.round(card.getBoundingClientRect().height)));
    observer.observe(card);
    return () => observer.disconnect();
  }, [saleCard]);
  const [searching, setSearching] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [customerMode, setCustomerMode] = useState<CustomerMode>("walk-in");
  const [customerId, setCustomerId] = useState("");
  const [saveCustomer, setSaveCustomer] = useState(true);
  const [payingNow, setPayingNow] = useState("");
  const [openSales, setOpenSales] = useState<OpenSale[]>([]);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [includePrior, setIncludePrior] = useState(false);
  const [priorAmounts, setPriorAmounts] = useState<Record<string, string>>({});
  const [paymentNote, setPaymentNote] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [taxRate, setTaxRate] = useState(0);
  const [quoting, setQuoting] = useState(false);
  const [mode, setMode] = useState<"cash" | "card" | "etransfer" | "split">("cash");
  const [split, setSplit] = useState({ cash: "", card: "", etransfer: "" });
  const [received, setReceived] = useState("");
  const [discountType, setDiscountType] = useState<"none" | "fixed" | "percent">("none");
  const [discountValue, setDiscountValue] = useState("");
  const [saleDate, setSaleDate] = useState(torontoToday);
  const [totalInput, setTotalInput] = useState("");
  const [totalTouched, setTotalTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(null);
  const today = torontoToday();

  function resetSaleForm() {
    saleKey.current = crypto.randomUUID();
    setQuery("");
    setResults([]);
    setCart([]);
    setCustomerName("");
    setEmail("");
    setPhone("");
    setCustomerMode("walk-in");
    setCustomerId("");
    setSaveCustomer(true);
    setPayingNow("");
    setOpenSales([]);
    setIncludePrior(false);
    setPriorAmounts({});
    setPaymentNote("");
    setQuote(null);
    setTaxRate(0);
    setMode("cash");
    setSplit({ cash: "", card: "", etransfer: "" });
    setReceived("");
    setDiscountType("none");
    setDiscountValue("");
    setSaleDate(torontoToday());
    setTotalInput("");
    setTotalTouched(false);
    setSubmitting(false);
    setCreatedOrderId(null);
  }

  useEffect(() => {
    const term = query.trim();
    if (term.length < 1) {
      setResults([]);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      fetch(`/api/admin/sales/products?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        .then(async (response) => {
          const body = (await response.json().catch(() => null)) as { products?: ProductResult[]; message?: string } | null;
          if (!response.ok) throw new Error(body?.message || "Search failed.");
          setResults(body?.products ?? []);
        })
        .catch((error: Error) => {
          if (error.name === "AbortError") return;
          setResults([]);
          notifySaleError(error.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    if (customerMode !== "existing" || !customerId) {
      setOpenSales([]);
      setLoadingBalance(false);
      setIncludePrior(false);
      setPriorAmounts({});
      return;
    }
    const controller = new AbortController();
    setLoadingBalance(true);
    fetch(`/api/admin/sales/customer?id=${encodeURIComponent(customerId)}`, { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as { sales?: OpenSale[]; message?: string } | null;
        if (!response.ok) throw new Error(body?.message || "The customer balance could not be loaded.");
        setOpenSales(body?.sales ?? []);
        setIncludePrior(false);
        setPriorAmounts({});
      })
      .catch((error: Error) => {
        if (error.name === "AbortError") return;
        setOpenSales([]);
        notifySaleError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingBalance(false);
      });
    return () => controller.abort();
  }, [customerMode, customerId]);

  const items = useMemo(
    () => cart.map((item) => ({
      id: item.id,
      quantity: item.quantity,
      tax: item.taxEnabled,
      unitPriceCents: item.unitPriceCents,
      taxCents: item.taxEnabled ? item.taxCents : 0,
    })),
    [cart],
  );

  useEffect(() => {
    if (taxRate < 1 || cart.length === 0) return;
    setCart((current) => {
      let changed = false;
      const next = current.map((item) => {
        if (!item.taxEnabled) return item;
        const taxCents = calcLineTax(item.unitPriceCents, item.quantity, taxRate, true);
        if (taxCents === item.taxCents) return item;
        changed = true;
        return withLineMoney(item, {}, taxRate);
      });
      return changed ? next : current;
    });
  }, [taxRate]);

  const lineMoneyIssue = useMemo(() => {
    for (const item of cart) {
      const price = parseMoney(item.priceInput, { emptyAsZero: false });
      const total = parseMoney(item.totalInput, { emptyAsZero: false });
      if (price == null || price < 0) return `Enter a valid price for ${item.name}.`;
      if (total == null || total < 0) return `Enter a valid total for ${item.name}.`;
    }
    return "";
  }, [cart]);
  const discountRequest = useMemo(() => {
    if (discountType === "none") return { ok: true as const, discount: null };
    const text = discountValue.trim();
    if (!text) return { ok: true as const, discount: null };
    if (discountType === "percent") {
      if (!/^\d{1,3}$/.test(text) || Number(text) < 1 || Number(text) > 100) return { ok: false as const, message: "Enter a whole percent from 1 to 100." };
      return { ok: true as const, discount: { type: "percent" as const, percent: Number(text) } };
    }
    const cents = parseDollars(text);
    if (cents == null || cents < 1) return { ok: false as const, message: "Enter a discount in dollars, such as 5.00." };
    return { ok: true as const, discount: { type: "fixed" as const, amountCents: cents } };
  }, [discountType, discountValue]);

  useEffect(() => {
    setTotalTouched(false);
  }, [items, discountRequest]);

  useEffect(() => {
    if (!items.length) {
      setQuote(null);
      return;
    }
    if (!discountRequest.ok) {
      setQuote(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setQuoting(true);
      fetch("/api/admin/sales/quote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items, discount: discountRequest.discount }),
      })
        .then(async (response) => {
          const body = (await response.json().catch(() => null)) as (Quote & { message?: string }) | null;
          if (!response.ok || !body || !Array.isArray(body.lines)) throw new Error(body?.message || "The sale total could not be calculated.");
          setQuote(body);
          if (typeof body.taxRate === "number" && Number.isInteger(body.taxRate) && body.taxRate >= 0) {
            setTaxRate(body.taxRate);
          }
        })
        .catch((error: Error) => {
          setQuote(null);
          notifySaleError(error.message);
        })
        .finally(() => setQuoting(false));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [discountRequest, items]);

  useEffect(() => {
    if (!quote) {
      if (!totalTouched) setTotalInput("");
      return;
    }
    if (!totalTouched) setTotalInput(dollars(quote.totalCents));
  }, [quote, totalTouched]);

  const priorSelection = useMemo(() => {
    if (!includePrior) return { ok: true as const, rows: [] as PriorRow[], totalCents: 0 };
    const rows: PriorRow[] = [];
    for (const sale of openSales) {
      const cents = parseDollars(priorAmounts[sale.id] ?? "");
      if (cents == null || cents < 0 || cents > sale.remainingCents) return { ok: false as const, message: `Enter an amount up to ${money(sale.remainingCents)} for ${sale.orderNumber}.` };
      if (cents > 0) rows.push({ orderId: sale.id, amountCents: cents });
    }
    if (!rows.length) return { ok: false as const, message: "Enter a payment toward the previous balance, or turn that option off." };
    return { ok: true as const, rows, totalCents: rows.reduce((sum, row) => sum + row.amountCents, 0) };
  }, [includePrior, openSales, priorAmounts]);

  const parsedTotalCents = parseDollars(totalInput);
  const saleTotalCents = quote && parsedTotalCents != null && parsedTotalCents >= 1 ? parsedTotalCents : null;
  const totalIssue = !quote
    ? ""
    : totalInput.trim() === ""
      ? "Enter the sale total."
      : parsedTotalCents == null || parsedTotalCents < 1
        ? "Enter a sale total of at least $0.01."
        : "";

  const paymentPlan = useMemo(() => {
    if (!discountRequest.ok) return { ok: false as const, message: discountRequest.message };
    if (!priorSelection.ok) return priorSelection;
    if (!quote) return { ok: false as const, message: quoting ? "Calculating the total." : cart.length ? "" : "Add a product to start the sale." };
    if (saleTotalCents == null) return { ok: false as const, message: totalIssue || "Enter the sale total." };
    const savedNew = customerMode === "new" && saveCustomer && customerName.trim().length >= 2;
    const linked = customerMode === "existing" ? Boolean(customerId) : savedNew;
    if (customerMode === "existing" && !customerId) return { ok: false as const, message: "Select a customer." };
    if (customerMode === "new" && customerName.trim().length < 2) return { ok: false as const, message: "Enter the new customer's name." };
    if (customerMode !== "walk-in") {
      const contact = saleContactIssue(email, phone);
      if (contact) return { ok: false as const, message: contact };
    }
    const payingText = payingNow.trim();
    const payingCents = !linked || payingText === "" ? saleTotalCents : parseDollars(payingText);
    if (payingCents == null || payingCents < 0 || payingCents > saleTotalCents) return { ok: false as const, message: "Enter the amount being paid now." };
    if (!linked && payingCents !== saleTotalCents) return { ok: false as const, message: "A walk-in sale must be paid in full." };
    const targetCents = payingCents + priorSelection.totalCents;
    if (targetCents === 0) return { ok: true as const, payments: [] as Payment[], priorPayments: [] as PriorPayment[] };
    const tenders = mode === "split"
      ? [
          { method: "cash" as const, amountCents: parseDollars(split.cash) },
          { method: "card" as const, amountCents: parseDollars(split.card) },
          { method: "etransfer" as const, amountCents: parseDollars(split.etransfer) },
        ]
      : [{ method: mode, amountCents: targetCents }];
    if (tenders.some((tender) => tender.amountCents == null)) return { ok: false as const, message: "Enter payment amounts in dollars, such as 50.00." };
    const entered = tenders.flatMap((tender) => tender.amountCents && tender.amountCents > 0 ? [{ method: tender.method, amountCents: tender.amountCents }] : []);
    if (mode === "split" && entered.length < 2) return { ok: false as const, message: "Enter at least two amounts that add up to the amount being paid." };
    const allocated = allocateTender(entered, payingCents, priorSelection.rows);
    if (!allocated) return { ok: false as const, message: `Payments must equal ${money(targetCents)}.` };
    return { ok: true as const, payments: allocated.salePayments, priorPayments: allocated.priorPayments };
  }, [cart.length, customerId, customerMode, customerName, discountRequest, email, mode, payingNow, phone, priorSelection, quote, quoting, saleTotalCents, saveCustomer, split, totalIssue]);

  const linkedCustomer = customerMode === "existing" ? Boolean(customerId) : customerMode === "new" && saveCustomer && customerName.trim().length >= 2;
  const payingPreview = saleTotalCents == null ? null : !linkedCustomer || payingNow.trim() === "" ? saleTotalCents : parseDollars(payingNow);
  const dueCents = payingPreview != null && priorSelection.ok ? payingPreview + priorSelection.totalCents : null;
  const splitCash = parseDollars(split.cash);
  const splitCard = parseDollars(split.card);
  const splitTransfer = parseDollars(split.etransfer);
  const enteredCents = splitCash != null && splitCard != null && splitTransfer != null ? splitCash + splitCard + splitTransfer : null;
  const splitGap = enteredCents != null && dueCents != null ? dueCents - enteredCents : null;
  const cashDue = mode === "cash" ? dueCents ?? 0 : mode === "split" ? splitCash ?? 0 : 0;
  const receivedCents = parseDollars(received);
  const cashReady = cashDue === 0 || (receivedCents != null && receivedCents >= cashDue);
  const saleDateIssue = !/^\d{4}-\d{2}-\d{2}$/.test(saleDate) || saleDate > today
    ? "Choose today or an earlier sale date."
    : "";
  const blockMessage = saleDateIssue || lineMoneyIssue || totalIssue || saleCompleteBlock({
    submitting,
    quoting,
    planOk: paymentPlan.ok,
    planMessage: paymentPlan.ok ? "" : paymentPlan.message,
    cashReady,
    received,
  });
  const canComplete = blockMessage === "" && !submitting;
  const changeCents = cashDue > 0 && receivedCents != null && receivedCents >= cashDue ? receivedCents - cashDue : null;
  const outstandingCents = openSales.reduce((sum, sale) => sum + sale.remainingCents, 0);
  const saleBody = {
    saleKey: saleKey.current,
    saleDate,
    customerName: customerMode === "walk-in" ? "" : customerName,
    email: customerMode === "walk-in" ? "" : email,
    phone: customerMode === "walk-in" ? "" : phone,
    items,
    discount: discountRequest.ok ? discountRequest.discount : null,
    totalOverrideCents: saleTotalCents != null && quote && saleTotalCents !== quote.totalCents ? saleTotalCents : null,
    customer: customerMode === "existing"
      ? { mode: "existing", id: customerId }
      : customerMode === "new"
        ? { mode: "new", save: saveCustomer, name: customerName, phone, email }
        : { mode: "walk-in" },
    payments: paymentPlan.ok ? paymentPlan.payments : [],
    priorPayments: paymentPlan.ok ? paymentPlan.priorPayments : [],
    paymentNote,
  };

  function addProduct(product: ProductResult) {
    setCart((current) => {
      const existing = current.find((item) => item.id === product.id);
      const max = product.trackInventory ? Math.min(99, product.stockQuantity) : 99;
      if (!existing) {
        return [...current, withLineMoney({
          ...product,
          quantity: 1,
          taxEnabled: true,
          unitPriceCents: roundToCent(product.unitPriceCents),
          taxCents: 0,
          priceInput: dollars(product.unitPriceCents),
          totalInput: dollars(product.unitPriceCents),
        }, {}, taxRate)];
      }
      return current.map((item) => item.id === product.id
        ? withLineMoney(item, { quantity: Math.min(max, item.quantity + 1) }, taxRate)
        : item);
    });
  }

  function updateLine(id: string, patch: Partial<Pick<CartItem, "quantity" | "unitPriceCents" | "taxEnabled">>) {
    setCart((current) => current.map((item) => item.id === id ? withLineMoney(item, patch, taxRate) : item));
  }

  /** Header checkbox: turns tax on or off for every product in the cart at once. */
  function setAllTax(enabled: boolean) {
    setCart((current) => current.map((item) => withLineMoney(item, { taxEnabled: enabled }, taxRate)));
  }

  function commitPrice(id: string, raw: string) {
    const cents = parseMoney(raw, { emptyAsZero: false });
    setCart((current) => current.map((row) => {
      if (row.id !== id) return row;
      if (cents == null) return withLineMoney(row, {}, taxRate);
      return withLineMoney(row, { unitPriceCents: cents }, taxRate);
    }));
  }

  function commitTotal(id: string, raw: string) {
    const cents = parseMoney(raw, { emptyAsZero: false });
    setCart((current) => current.map((row) => {
      if (row.id !== id) return row;
      if (cents == null) return withLineMoney(row, {}, taxRate);
      if (!row.taxEnabled || taxRate < 1) {
        const unitPriceCents = roundToCent(cents / row.quantity);
        return withLineMoney(row, { unitPriceCents }, taxRate);
      }
      // Inclusive total → pre-tax subtotal, then unit price rounded to the nearest cent.
      const subtotal = Number((BigInt(cents) * BigInt(10000)) / BigInt(10000 + taxRate));
      const unitPriceCents = roundToCent(subtotal / row.quantity);
      return withLineMoney(row, { unitPriceCents }, taxRate);
    }));
  }

  async function completeSale() {
    if (blockMessage || submitting) return;
    setSubmitting(true);
    try {
      const response = await fetch("/api/admin/sales", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(saleBody),
      });
      const body = (await response.json().catch(() => null)) as { orderId?: string; message?: string } | null;
      if (!response.ok || !body?.orderId) {
        notifySaleError(body?.message || "The sale could not be saved.");
        setSubmitting(false);
        return;
      }
      setCreatedOrderId(body.orderId);
      setSubmitting(false);
      toast.success("Sale completed.");
    } catch {
      notifySaleError("The sale could not be saved.");
      setSubmitting(false);
    }
  }

  const taxedLineCount = cart.filter((item) => item.taxEnabled).length;
  const allLinesTaxed = cart.length > 0 && taxedLineCount === cart.length;
  const someLinesTaxed = taxedLineCount > 0 && !allLinesTaxed;

  return (
    <div className="admin-catalog in-store-sale">
      <SaleCreatedDialog
        orderId={createdOrderId}
        open={Boolean(createdOrderId)}
        onAddNewSale={resetSaleForm}
      />
      <section className="admin-panel-card">
        <h1>In-Store Sale</h1>
        <p>Search the catalog, including unpublished products. Archived products stay hidden.</p>
      </section>
      <div className="in-store-layout">
        <section
          className={`admin-panel-card in-store-products${results.length ? " in-store-products-searching" : ""}`}
          style={results.length && saleHeight ? ({ "--sale-h": `${saleHeight}px` } as CSSProperties) : undefined}
        >
          <h2>Products</h2>
          <label>
            Search
            <input type="text" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, SKU, or slug" autoComplete="off" />
          </label>
          {searching ? <p>Searching…</p> : null}
          {results.length ? (
            <ul className="in-store-results">
              {results.map((product) => {
                const blocked = product.trackInventory && product.stockQuantity < 1;
                return (
                  <li key={product.id}>
                    <button
                      className="in-store-result-row"
                      type="button"
                      disabled={blocked}
                      onClick={() => addProduct(product)}
                      aria-label={blocked ? `${product.name} is out of stock` : `Add ${product.name} to sale`}
                    >
                      <span>
                        <strong>{product.name}</strong>
                        <small>{product.sku} · {money(product.unitPriceCents)} · {product.trackInventory ? `${product.stockQuantity} in stock` : "Inventory not tracked"}{product.published ? "" : " · Unpublished"}</small>
                      </span>
                      <span className="in-store-result-action">{blocked ? "Out of stock" : "Add"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : query.trim() && !searching ? <p>No products found.</p> : <p>Search includes unpublished products.</p>}
        </section>
        <section className="admin-panel-card" ref={setSaleCard}>
          <h2>Sale</h2>
          <label className="in-store-section">Sale date
            <input
              type="date"
              value={saleDate}
              max={today}
              required
              onChange={(event) => setSaleDate(event.target.value)}
            />
          </label>
          {cart.length === 0 ? <p>No products in this sale.</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table in-store-line-table admin-stack-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Price</th>
                    <th>
                      <label className="in-store-tax-head">
                        <TaxAllCheckbox
                          checked={allLinesTaxed}
                          mixed={someLinesTaxed}
                          onChange={setAllTax}
                        />
                        Tax{taxRate ? ` (${rateLabel(taxRate)}%)` : ""}
                      </label>
                    </th>
                    <th>Total</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {cart.map((item) => {
                    const max = item.trackInventory ? Math.min(99, item.stockQuantity) : 99;
                    return (
                      <tr key={item.id}>
                        <td data-label="Product" className="admin-stack-title">{item.name}<br /><small>{item.sku}</small></td>
                        <td data-label="Qty">
                          <input aria-label={`Quantity for ${item.name}`} type="number" min={1} max={max} value={item.quantity} onChange={(event) => {
                            const quantity = Number(event.target.value);
                            if (!Number.isInteger(quantity) || quantity < 1 || quantity > max) return;
                            updateLine(item.id, { quantity });
                          }} />
                        </td>
                        <td data-label="Price">
                          <input
                            aria-label={`Price for ${item.name}`}
                            className="in-store-money"
                            inputMode="decimal"
                            value={item.priceInput}
                            placeholder="0"
                            onChange={(event) => {
                              const value = event.target.value;
                              if (!isCentsDraft(value)) return;
                              const cents = parseMoney(value, { emptyAsZero: false });
                              setCart((current) => current.map((row) => {
                                if (row.id !== item.id) return row;
                                if (cents == null) return { ...row, priceInput: value };
                                return {
                                  ...withLineMoney(row, { unitPriceCents: cents }, taxRate, { syncInputs: false }),
                                  priceInput: value,
                                };
                              }));
                            }}
                            onBlur={(event) => commitPrice(item.id, event.target.value)}
                          />
                        </td>
                        <td data-label="Tax">
                          <label className="admin-check">
                            <input
                              type="checkbox"
                              checked={item.taxEnabled}
                              onChange={(event) => updateLine(item.id, { taxEnabled: event.target.checked })}
                            />
                            {taxRate ? `${rateLabel(taxRate)}%` : "Tax"}
                          </label>
                        </td>
                        <td data-label="Total">
                          <input
                            aria-label={`Total for ${item.name}`}
                            className="in-store-money"
                            inputMode="decimal"
                            value={item.totalInput}
                            placeholder="0"
                            onChange={(event) => {
                              const value = event.target.value;
                              if (!isCentsDraft(value)) return;
                              setCart((current) => current.map((row) => row.id === item.id ? { ...row, totalInput: value } : row));
                            }}
                            onBlur={(event) => commitTotal(item.id, event.target.value)}
                          />
                        </td>
                        <td className="admin-stack-action"><button className="admin-quiet" type="button" onClick={() => setCart((current) => current.filter((row) => row.id !== item.id))}>Remove</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="in-store-totals" aria-label="Sale totals">
          <p><span>Subtotal</span><strong> {quote ? money(quote.subtotalCents + quote.discountCents) : "—"}</strong></p>
          {quote && quote.discountCents > 0 ? <p><span>Discount</span><strong>−{money(quote.discountCents)}</strong></p> : null}
          <p><span>Tax{quote ? ` (${rateLabel(quote.taxRate)}%)` : ""}</span><strong>{quote ? money(quote.taxCents) : "—"}</strong></p>
          <label className="in-store-grand-total">
            <span>Total</span>
            <input
              inputMode="decimal"
              value={totalInput}
              onChange={(event) => {
                if (!isCentsDraft(event.target.value)) return;
                setTotalTouched(true);
                setTotalInput(event.target.value);
              }}
              placeholder={quote ? dollars(quote.totalCents) : "0"}
              disabled={!quote}
              aria-label="Sale total"
            />
          </label>
          {quote && saleTotalCents != null && saleTotalCents !== roundToCent(quote.totalCents) ? (
            <p className="admin-help">Calculated total was {money(quote.totalCents)}. Payments use the edited total.</p>
          ) : null}
          </div>
          <CustomerChoice
            mode={customerMode}
            onMode={(next) => {
              setCustomerMode(next);
              setCustomerId("");
              setPayingNow("");
              if (next === "walk-in") {
                setCustomerName("");
                setPhone("");
                setEmail("");
              }
              if (next === "new") setSaveCustomer(true);
            }}
            selectedId={customerId}
            onSelect={(customer) => {
              setCustomerId(customer?.id ?? "");
              if (!customer) return;
              setCustomerName(customer.name);
              setPhone(customer.phone ?? "");
              setEmail(customer.email ?? "");
            }}
            name={customerName}
            phone={phone}
            email={email}
            onName={setCustomerName}
            onPhone={setPhone}
            onEmail={setEmail}
            walkInDetails={false}
            saveCustomer={saveCustomer}
            onSaveCustomer={setSaveCustomer}
          />
          {customerMode === "existing" && customerId ? (
            <section className="in-store-customer">
              <h2>Outstanding balance</h2>
              {loadingBalance ? <p>Loading balance…</p> : <p><strong>{money(outstandingCents)}</strong></p>}
              {openSales.length ? (
                <div className="admin-table-wrap">
                  <table className="admin-table admin-stack-table">
                    <thead>
                      <tr><th>Order</th><th>Date</th><th>Total</th><th>Paid</th><th>Remaining</th></tr>
                    </thead>
                    <tbody>
                      {openSales.map((sale) => (
                        <tr key={sale.id}>
                          <td data-label="Order">{sale.orderNumber}</td>
                          <td data-label="Date">{when(sale.createdAt)}</td>
                          <td data-label="Total">{money(sale.totalCents)}</td>
                          <td data-label="Paid">{money(sale.paidCents)}</td>
                          <td data-label="Remaining">{money(sale.remainingCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : loadingBalance ? null : <p>No unpaid sales.</p>}
              {openSales.length ? (
                <label className="admin-check">
                  <input
                    type="checkbox"
                    checked={includePrior}
                    onChange={(event) => {
                      const next = event.target.checked;
                      setIncludePrior(next);
                      setPriorAmounts(next ? Object.fromEntries(openSales.map((sale) => [sale.id, moneyToInput(sale.remainingCents)])) : {});
                    }}
                  />
                  Include payment toward previous balance
                </label>
              ) : null}
              {includePrior ? openSales.map((sale) => (
                <label key={sale.id}>Payment toward {sale.orderNumber}
                  <input inputMode="decimal" value={priorAmounts[sale.id] ?? ""} onChange={(event) => { if (isCentsDraft(event.target.value)) setPriorAmounts((current) => ({ ...current, [sale.id]: event.target.value })); }} placeholder="0.00" />
                </label>
              )) : null}
            </section>
          ) : null}
          <fieldset className="in-store-section">
            <legend>Discount</legend>
            <div className="in-store-payments">
              {(["none", "fixed", "percent"] as const).map((value) => (
                <label key={value}>
                  <input type="radio" name="sale-discount" checked={discountType === value} onChange={() => { setDiscountType(value); setDiscountValue(""); }} />
                  {value === "none" ? "No discount" : value === "fixed" ? "Fixed amount" : "Percent"}
                </label>
              ))}
            </div>
            {discountType === "none" ? null : (
              <label>{discountType === "fixed" ? "Discount amount" : "Discount percent"}
                <input inputMode="decimal" value={discountValue} onChange={(event) => { if (discountType !== "fixed" || isCentsDraft(event.target.value)) setDiscountValue(event.target.value); }} placeholder={discountType === "fixed" ? "0.00" : "10"} />
              </label>
            )}
          </fieldset>
          <fieldset className="in-store-section">
            <legend>Payment</legend>
            <div className="in-store-payments">
              {(["cash", "card", "etransfer", "split"] as const).map((value) => (
                <label key={value}>
                  <input type="radio" name="sale-payment" checked={mode === value} onChange={() => setMode(value)} />
                  {value === "cash" ? "Cash" : value === "card" ? "Card machine" : value === "etransfer" ? "E-Transfer" : "Split payment"}
                </label>
              ))}
            </div>
            {linkedCustomer ? (
              <label>Paying now
                <input inputMode="decimal" value={payingNow} onChange={(event) => { if (isCentsDraft(event.target.value)) setPayingNow(event.target.value); }} placeholder="Leave blank to pay the total" />
              </label>
            ) : null}
            {paymentPlan.ok && saleTotalCents != null && linkedCustomer ? (
              <p>Balance: {money(saleTotalCents - paymentPlan.payments.reduce((sum, payment) => sum + payment.amountCents, 0))}</p>
            ) : null}
            {mode === "split" ? (
              <>
                <div className="admin-form-grid">
                  <label>Cash <input inputMode="decimal" value={split.cash} onChange={(event) => { if (isCentsDraft(event.target.value)) setSplit((current) => ({ ...current, cash: event.target.value })); }} placeholder="0.00" /></label>
                  <label>Card machine <input inputMode="decimal" value={split.card} onChange={(event) => { if (isCentsDraft(event.target.value)) setSplit((current) => ({ ...current, card: event.target.value })); }} placeholder="0.00" /></label>
                  <label>E-Transfer <input inputMode="decimal" value={split.etransfer} onChange={(event) => { if (isCentsDraft(event.target.value)) setSplit((current) => ({ ...current, etransfer: event.target.value })); }} placeholder="0.00" /></label>
                </div>
                <p>Total entered: {enteredCents == null ? "—" : money(enteredCents)}</p>
                <p>{splitGap == null ? "Remaining: —" : splitGap > 0 ? `Remaining: ${money(splitGap)}` : splitGap < 0 ? `Overpaid: ${money(-splitGap)}` : "Remaining: $0.00"}</p>
                {quote && splitCard != null && splitCard > 0 ? <CardTaxInfo amountCents={splitCard} taxRate={quote.taxRate} /> : null}
              </>
            ) : null}
            {mode === "card" && dueCents != null ? <p>Card machine amount: {money(dueCents)}. Take this payment on the shop card terminal.</p> : null}
            {mode === "card" && quote && dueCents != null && dueCents > 0 ? <CardTaxInfo amountCents={dueCents} taxRate={quote.taxRate} /> : null}
            {cashDue > 0 ? (
              <div className="in-store-tender">
                <label>Amount received
                  <input inputMode="decimal" value={received} onChange={(event) => { if (isCentsDraft(event.target.value)) setReceived(event.target.value); }} placeholder="0.00" />
                </label>
                <p>Change to return: {changeCents == null ? "—" : money(changeCents)}</p>
              </div>
            ) : null}
          </fieldset>
          <label className="in-store-section">Internal payment note
            <textarea value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} maxLength={500} rows={2} placeholder="Optional" />
          </label>
          <span className="in-store-complete" onClick={() => notifySaleError(blockMessage)}>
            <button className="admin-primary" type="button" disabled={!canComplete} onClick={completeSale}>
              {submitting ? "Saving sale…" : "Complete sale"}
            </button>
          </span>
        </section>
      </div>
    </div>
  );
}
