"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { InvoiceData } from "@/lib/admin/invoice";

type FormatId = "epson-80" | "thermal-58" | "a4" | "letter";
type FormatKind = "thermal" | "sheet";

type FormatOption = {
  id: FormatId;
  group: "Epson receipt printer" | "Brother laser printer";
  label: string;
  hint: string;
  printer: string;
  pageWidth: string;
  kind: FormatKind;
};

const formats: FormatOption[] = [
  {
    id: "epson-80",
    group: "Epson receipt printer",
    label: "Epson receipt (80 mm)",
    hint: "EPSON TM-T88III · continuous roll, cut to content",
    printer: "EPSON TM-T88III Receipt",
    pageWidth: "80mm",
    kind: "thermal",
  },
  {
    id: "thermal-58",
    group: "Epson receipt printer",
    label: "Narrow receipt (58 mm)",
    hint: "Small thermal rolls if the Epson is set to 58 mm paper",
    printer: "EPSON TM-T88III Receipt",
    pageWidth: "58mm",
    kind: "thermal",
  },
  {
    id: "a4",
    group: "Brother laser printer",
    label: "A4 sheet",
    hint: "Brother MFC-L2700DW · 210 × 297 mm",
    printer: "Brother MFC-L2700DW series",
    pageWidth: "A4",
    kind: "sheet",
  },
  {
    id: "letter",
    group: "Brother laser printer",
    label: "Letter sheet",
    hint: "Brother MFC-L2700DW · 8.5 × 11 in",
    printer: "Brother MFC-L2700DW series",
    pageWidth: "Letter",
    kind: "sheet",
  },
];

const storageKey = "touchtel-invoice-format";
const legacyFormatMap: Record<string, FormatId> = {
  "thermal-75": "epson-80",
  "thermal-50": "thermal-58",
  "ql-800": "epson-80",
};

function isFormat(value: string | null): value is FormatId {
  return formats.some((format) => format.id === value);
}

function resolveFormat(value: string | null): FormatId | null {
  if (!value) return null;
  if (isFormat(value)) return value;
  return legacyFormatMap[value] ?? null;
}

function pxToMm(px: number) {
  return (px * 25.4) / 96;
}

/** Full invoice for Epson thermal rolls. */
function ThermalDocument({ invoice, format }: { invoice: InvoiceData; format: Extract<FormatId, "epson-80" | "thermal-58"> }) {
  const { business } = invoice;
  return (
    <div className={`inv inv-${format}`}>
      <header className="inv-head">
        <strong className="inv-biz">{business.name}</strong>
        <span>{business.address}</span>
        <span>{business.phone}</span>
        <span>{business.website}</span>
      </header>
      <hr />
      <div className="inv-center">
        <strong>{invoice.title.toUpperCase()}</strong>
      </div>
      <div className="inv-row"><span>No.</span><span>{invoice.number}</span></div>
      <div className="inv-row"><span>Date</span><span>{invoice.dateLabel}</span></div>
      <div className="inv-row"><span>Customer</span><span>{invoice.customer.name}</span></div>
      {invoice.customer.phone ? <div className="inv-row"><span>Phone</span><span>{invoice.customer.phone}</span></div> : null}
      {invoice.details.map((detail) => (
        <div className="inv-row" key={detail.label}><span>{detail.label}</span><span>{detail.value}</span></div>
      ))}
      <hr />
      {invoice.lines.map((line, index) => (
        <div className="inv-item" key={index}>
          <div className="inv-item-name">{line.name}</div>
          {line.sub ? <div className="inv-muted">{line.sub}</div> : null}
          {line.unit || line.total ? (
            <div className="inv-row">
              <span>{line.qty} x {line.unit}</span>
              <span>{line.total}</span>
            </div>
          ) : null}
          {line.note ? <div className="inv-muted">{line.note}</div> : null}
        </div>
      ))}
      {invoice.totals.length || invoice.payments.length ? (
        <>
          <hr />
          {invoice.totals.map((total) => (
            <div className={total.strong ? "inv-row inv-strong" : "inv-row"} key={total.label}>
              <span>{total.label}</span>
              <span>{total.value}</span>
            </div>
          ))}
          {invoice.payments.length ? (
            <>
              {invoice.totals.length ? <hr /> : null}
              {invoice.payments.map((payment, index) => (
                <div className="inv-row" key={index}><span>{payment.label}</span><span>{payment.value}</span></div>
              ))}
            </>
          ) : null}
        </>
      ) : null}
      <hr />
      {invoice.footer ? <p className="inv-footer">{invoice.footer}</p> : null}
      <p className="inv-center inv-thanks">Thank you!</p>
    </div>
  );
}

/** Full page invoice for Brother laser. */
function SheetDocument({ invoice, format }: { invoice: InvoiceData; format: Extract<FormatId, "a4" | "letter"> }) {
  const { business } = invoice;
  return (
    <div className={`inv inv-${format}`}>
      <header className="inv-page-head">
        <div>
          <strong className="inv-biz">{business.name}</strong>
          <div>{business.address}</div>
          <div>{business.phone} · {business.email}</div>
          <div>{business.website}</div>
        </div>
        <div className="inv-meta">
          <h1>{invoice.title}</h1>
          <div><span>Invoice no.</span> <strong>{invoice.number}</strong></div>
          <div><span>Date</span> {invoice.dateLabel}</div>
        </div>
      </header>

      <section className="inv-bill">
        <div>
          <h2>Billed to</h2>
          <div><strong>{invoice.customer.name}</strong></div>
          {invoice.customer.phone ? <div>{invoice.customer.phone}</div> : null}
          {invoice.customer.email ? <div>{invoice.customer.email}</div> : null}
        </div>
        {invoice.details.length ? (
          <div>
            <h2>Details</h2>
            {invoice.details.map((detail) => (
              <div key={detail.label}><span className="inv-muted">{detail.label}:</span> {detail.value}</div>
            ))}
          </div>
        ) : null}
      </section>

      <table className="inv-table">
        <thead>
          <tr>
            <th>Item</th>
            <th className="num">Qty</th>
            <th className="num">Unit price</th>
            {invoice.showTax ? <th className="num">Tax</th> : null}
            <th className="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((line, index) => (
            <tr key={index}>
              <td>
                {line.name}
                {line.sub ? <div className="inv-muted">{line.sub}</div> : null}
                {line.note ? <div className="inv-muted">{line.note}</div> : null}
              </td>
              <td className="num">{line.unit || line.total ? line.qty : ""}</td>
              <td className="num">{line.unit}</td>
              {invoice.showTax ? <td className="num">{line.tax}</td> : null}
              <td className="num">{line.total}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {invoice.totals.length || invoice.payments.length ? (
        <section className="inv-summary">
          <div className="inv-payments">
            {invoice.payments.length ? (
              <>
                <h2>Payments</h2>
                {invoice.payments.map((payment, index) => (
                  <div className="inv-row" key={index}><span>{payment.label}</span><span>{payment.value}</span></div>
                ))}
              </>
            ) : null}
          </div>
          <div className="inv-totals">
            {invoice.totals.map((total) => (
              <div className={total.strong ? "inv-row inv-strong" : "inv-row"} key={total.label}>
                <span>{total.label}</span>
                <span>{total.value}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {invoice.footer ? <p className="inv-footer">{invoice.footer}</p> : null}
      <p className="inv-thanks inv-center">Thank you for your business.</p>
    </div>
  );
}

function InvoiceDocument({ invoice, format }: { invoice: InvoiceData; format: FormatId }) {
  if (format === "a4" || format === "letter") return <SheetDocument invoice={invoice} format={format} />;
  return <ThermalDocument invoice={invoice} format={format} />;
}

function measurePrintHeightMm(root: HTMLElement) {
  const target = root.querySelector<HTMLElement>(".inv") ?? root;
  const heightPx = Math.max(target.scrollHeight, target.getBoundingClientRect().height);
  return Math.max(40, Math.ceil(pxToMm(heightPx)) + 2);
}

export function PrintInvoiceButton({
  invoice,
  label = "Print invoice",
  autoOpen = false,
  className = "admin-danger no-print",
}: {
  invoice: InvoiceData;
  label?: string;
  /** Open the print options straight away (used by ?print=1 links). */
  autoOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(autoOpen);
  const [format, setFormat] = useState<FormatId>("epson-80");
  const [mounted, setMounted] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const saved = resolveFormat(window.localStorage.getItem(storageKey));
    if (saved) setFormat(saved);
  }, []);

  const choose = (next: FormatId) => {
    setFormat(next);
    window.localStorage.setItem(storageKey, next);
  };

  const print = useCallback(() => {
    const selected = formats.find((item) => item.id === format)!;
    const root = printRef.current;
    if (!root) return;

    const style = document.createElement("style");
    style.setAttribute("data-invoice-page", "");

    // Apply print mode first so width/layout match what the printer will use, then measure.
    document.body.setAttribute("data-invoice-print", format);
    root.setAttribute("data-measuring", "1");

    window.requestAnimationFrame(() => {
      if (selected.kind === "thermal") {
        const heightMm = measurePrintHeightMm(root);
        style.textContent = `
          @page { size: ${selected.pageWidth} ${heightMm}mm; margin: 0; }
          html, body { width: ${selected.pageWidth} !important; height: auto !important; margin: 0 !important; padding: 0 !important; }
        `;
      } else {
        style.textContent = `
          @page { size: ${selected.pageWidth} portrait; margin: 12mm; }
          html, body { margin: 0 !important; padding: 0 !important; }
        `;
      }

      document.head.appendChild(style);
      root.removeAttribute("data-measuring");

      const cleanup = () => {
        style.remove();
        document.body.removeAttribute("data-invoice-print");
        window.removeEventListener("afterprint", cleanup);
      };
      window.addEventListener("afterprint", cleanup);
      window.requestAnimationFrame(() => window.print());
    });
  }, [format]);

  const groups = Array.from(new Set(formats.map((item) => item.group)));
  const selected = formats.find((item) => item.id === format)!;
  const wideDialog = selected.kind === "sheet";

  return (
    <>
      <button className={className} type="button" onClick={() => setOpen(true)}>
        {label}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className={`invoice-print-dialog max-h-[92vh] ${wideDialog ? "sm:max-w-[760px]" : "sm:max-w-xl"}`}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>Print {invoice.title.toLowerCase()}</DialogTitle>
            <DialogDescription>
              Pick a paper layout below. When the browser print window opens, choose printer{" "}
              <strong>{selected.printer}</strong>
              {selected.kind === "thermal" ? ". Also turn off Headers and footers, and set Margins to None" : ""}.
            </DialogDescription>
          </DialogHeader>
          <div className="invoice-format-groups">
            {groups.map((group) => (
              <fieldset key={group} className="invoice-format-group">
                <legend>{group}</legend>
                {formats.filter((item) => item.group === group).map((item) => (
                  <label key={item.id} className={item.id === format ? "invoice-format is-selected" : "invoice-format"}>
                    <input type="radio" name="invoice-format" value={item.id} checked={item.id === format} onChange={() => choose(item.id)} />
                    <span>
                      <strong>{item.label}</strong>
                      <small>{item.hint}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          <div className="invoice-preview" aria-label={`Preview, ${selected.label}`}>
            <div className={`invoice-preview-paper invoice-preview-${format}`}>
              <InvoiceDocument invoice={invoice} format={format} />
            </div>
          </div>
          <div className="invoice-dialog-actions">
            <button className="invoice-btn invoice-btn-outline" type="button" onClick={() => setOpen(false)}>Cancel</button>
            <button className="invoice-btn invoice-btn-primary" type="button" onClick={print}>Print {selected.label}</button>
          </div>
        </DialogContent>
      </Dialog>
      {mounted
        ? createPortal(
            <div className="invoice-print-root" ref={printRef} data-format={format} aria-hidden="true">
              <InvoiceDocument invoice={invoice} format={format} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
