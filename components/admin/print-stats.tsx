"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type SheetId = "a4" | "letter";
type StatsRow = { label: string; amount: string; share: string };
export type StatsPrintSection = { title: string; note: string; rows: StatsRow[]; total?: { label: string; amount: string } };
export type StatsPrintData = {
  businessName: string;
  from: string;
  to: string;
  daily: StatsPrintSection | null;
  payments: StatsPrintSection | null;
};

const sheets: { id: SheetId; label: string; hint: string; pageWidth: string }[] = [
  { id: "a4", label: "A4 sheet", hint: "Brother MFC-L2700DW · 210 × 297 mm", pageWidth: "A4" },
  { id: "letter", label: "Letter sheet", hint: "Brother MFC-L2700DW · 8.5 × 11 in", pageWidth: "Letter" },
];
const storageKey = "touchtel-stats-print-sheet";

function printedAtLabel() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" }).format(new Date());
}

function StatsDocument({ data, sheet, sections, printedAt }: {
  data: StatsPrintData; sheet: SheetId; sections: { daily: boolean; payments: boolean }; printedAt: string;
}) {
  const chosen = [sections.daily ? data.daily : null, sections.payments ? data.payments : null].filter(Boolean) as StatsPrintSection[];
  return (
    <div className={`inv inv-${sheet}`}>
      <header className="inv-page-head">
        <div>
          <strong className="inv-biz">{data.businessName}</strong>
          <div>Sales statistics</div>
        </div>
        <div className="inv-meta">
          <div><span>Time frame</span> <strong>{data.from} — {data.to}</strong></div>
          <div><span>Printed</span> {printedAt} (Toronto)</div>
        </div>
      </header>
      {chosen.map((section) => (
        <section key={section.title} className="inv-stats-section">
          <h2>{section.title}</h2>
          <p className="inv-muted">{section.note}</p>
          <table className="inv-table">
            <thead><tr><th>Name</th><th className="num">Amount</th><th className="num">Share</th></tr></thead>
            <tbody>
              {section.rows.map((row) => (
                <tr key={row.label}><td>{row.label}</td><td className="num">{row.amount}</td><td className="num">{row.share}</td></tr>
              ))}
              {section.total ? (
                <tr className="inv-strong"><td>{section.total.label}</td><td className="num">{section.total.amount}</td><td className="num" /></tr>
              ) : null}
            </tbody>
          </table>
        </section>
      ))}
      {chosen.length === 0 ? <p className="inv-muted">Nothing selected.</p> : null}
    </div>
  );
}

export function PrintStatsButton({ data }: { data: StatsPrintData }) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<SheetId>("a4");
  const sections = { daily: true, payments: true };
  const [printedAt, setPrintedAt] = useState("");
  const [mounted, setMounted] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const saved = window.localStorage.getItem(storageKey);
    if (saved === "a4" || saved === "letter") setSheet(saved);
  }, []);

  const choose = (next: SheetId) => {
    setSheet(next);
    window.localStorage.setItem(storageKey, next);
  };

  const print = useCallback(() => {
    const selected = sheets.find((item) => item.id === sheet)!;
    setPrintedAt(printedAtLabel());
    const style = document.createElement("style");
    style.setAttribute("data-invoice-page", "");
    style.textContent = `@page { size: ${selected.pageWidth} portrait; margin: 12mm; } html, body { margin: 0 !important; padding: 0 !important; }`;
    document.head.appendChild(style);
    document.body.setAttribute("data-invoice-print", sheet);
    const cleanup = () => {
      style.remove();
      document.body.removeAttribute("data-invoice-print");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    // Two frames so the print copy re-renders with the fresh print time first.
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.print()));
  }, [sheet]);


  return (
    <>
      <button className="admin-danger admin-print-stats-btn no-print" type="button" onClick={() => { setPrintedAt(printedAtLabel()); setOpen(true); }}>
        Print
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="invoice-print-dialog max-h-[92vh] sm:max-w-[760px]" onOpenAutoFocus={(event) => event.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Print statistics</DialogTitle>
            <DialogDescription>
              Choose the paper size. Daily sale summary and Payment method statistics are both printed. When the browser print window opens, choose printer <strong>Brother MFC-L2700DW series</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="invoice-format-groups invoice-format-groups-row">
            <fieldset className="invoice-format-group">
              <legend>Brother laser printer</legend>
              {sheets.map((item) => (
                <label key={item.id} className={item.id === sheet ? "invoice-format is-selected" : "invoice-format"}>
                  <input type="radio" name="stats-sheet" value={item.id} checked={item.id === sheet} onChange={() => choose(item.id)} />
                  <span><strong>{item.label}</strong><small>{item.hint}</small></span>
                </label>
              ))}
            </fieldset>
          </div>
          <div className="invoice-preview" aria-label="Print preview">
            <div className={`invoice-preview-paper invoice-preview-${sheet}`}>
              <StatsDocument data={data} sheet={sheet} sections={sections} printedAt={printedAt} />
            </div>
          </div>
          <div className="invoice-dialog-actions">
            <button className="invoice-btn invoice-btn-outline" type="button" onClick={() => setOpen(false)}>Cancel</button>
            <button className="invoice-btn invoice-btn-primary" type="button" onClick={print}>Print {sheets.find((item) => item.id === sheet)!.label}</button>
          </div>
        </DialogContent>
      </Dialog>
      {mounted
        ? createPortal(
            <div className="invoice-print-root" ref={printRef} data-format={sheet} aria-hidden="true">
              <StatsDocument data={data} sheet={sheet} sections={sections} printedAt={printedAt} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
