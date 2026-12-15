"use client";

import { useEffect, useState } from "react";

function shareText(repairNumber: string, link: string) {
  return `Your TouchTel repair tracking ID is ${repairNumber}.\nTrack it: ${link}`;
}

export function RepairShareActions({ repairNumber, phone, trackingUrl }: { repairNumber: string; phone?: string; trackingUrl?: string }) {
  const [copied, setCopied] = useState("");
  const [link, setLink] = useState("");

  useEffect(() => {
    const path = trackingUrl?.startsWith("/") ? trackingUrl : `/track?id=${encodeURIComponent(repairNumber)}`;
    setLink(trackingUrl?.startsWith("http") ? trackingUrl : `${window.location.origin}${path}`);
  }, [repairNumber, trackingUrl]);

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setCopied("");
    }
  }

  const digits = (phone ?? "").replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  const whatsApp = link ? `https://wa.me/${local.length === 10 ? `1${local}` : ""}?text=${encodeURIComponent(shareText(repairNumber, link))}` : "";

  return (
    <div className="repair-share-actions">
      <button className="admin-quiet" type="button" onClick={() => copy(repairNumber, "ID")}>Copy Tracking ID</button>
      {whatsApp ? <a className="admin-quiet" href={whatsApp} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a> : <span className="admin-quiet">Share on WhatsApp</span>}
      {copied ? <p role="status">Tracking ID copied.</p> : null}
    </div>
  );
}
