"use client";

import { PrintInvoiceButton } from "@/components/admin/print-invoice";
import { RepairShareActions } from "@/components/admin/repair-share-actions";
import { CustomerChoice, type CustomerMode } from "@/components/admin/customer-choice";
import { ServiceMultiSelect } from "@/components/repair/service-multi-select";
import type { InvoiceData } from "@/lib/admin/invoice";
import { canadianMessages, normalizeCanadianPhone } from "@/lib/address/canada";
import { brandsByDevice, deviceTypes, services, type DeviceType } from "@/lib/repair/catalog";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type CreatedRepair = {
  repairNumber: string;
  repairId: string;
  trackingUrl: string;
  phone: string;
  emailStatus: "sent" | "skipped" | "not-configured" | "failed";
  invoice: InvoiceData;
};

const emailNotes: Record<CreatedRepair["emailStatus"], string> = {
  sent: "The tracking ID and link were emailed to the customer.",
  skipped: "No email was entered. Give the customer this tracking ID.",
  "not-configured": "Email is not configured, so nothing was sent. Give the customer this tracking ID.",
  failed: "The repair was saved, but the email could not be sent. Give the customer this tracking ID.",
};

export function WalkInRepairForm() {
  const [device, setDevice] = useState<DeviceType>("Mobile Phone");
  const [brand, setBrand] = useState("Apple");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<CreatedRepair | null>(null);
  const [customerMode, setCustomerMode] = useState<CustomerMode>("walk-in");
  const [customerId, setCustomerId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [saveCustomer, setSaveCustomer] = useState(true);
  const [model, setModel] = useState("");
  const [issue, setIssue] = useState("");
  const [selectedServices, setSelectedServices] = useState<string[]>([services[0]]);
  const brands = useMemo(() => brandsByDevice[device], [device]);

  function createBlockMessage() {
    if (submitting) return "";
    if (customerMode === "existing" && !customerId) return "Select a customer.";
    if (customerMode !== "existing" && name.trim().length < 2) return "Enter the customer's name.";
    // Match API: normalizeCanadianPhone (not just "has some digits").
    if (customerMode !== "existing" && !normalizeCanadianPhone(phone)) {
      return canadianMessages.phone;
    }
    const trimmedEmail = email.trim();
    if (customerMode !== "existing" && trimmedEmail && !EMAIL_PATTERN.test(trimmedEmail.toLowerCase())) {
      return "Enter a valid email address, or leave it blank.";
    }
    if (!model.trim()) return "Enter the device model.";
    if (selectedServices.length < 1) return "Select at least one service.";
    if (issue.trim().length < 10) return "Describe the problem in at least 10 characters.";
    return "";
  }

  const blockMessage = createBlockMessage();
  const canCreate = blockMessage === "" && !submitting;

  useEffect(() => {
    if (!blockMessage && message) setMessage("");
  }, [blockMessage, message]);

  function notifyRepairBlock() {
    if (!blockMessage) return;
    toast.dismiss("create-repair");
    toast.error(blockMessage, { id: "create-repair", duration: 6000 });
    setMessage(blockMessage);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (!canCreate) {
      notifyRepairBlock();
      return;
    }
    setSubmitting(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/repairs/walk-in", { method: "POST", body: new FormData(event.currentTarget) });
      const body = (await response.json().catch(() => null)) as (CreatedRepair & { message?: string }) | null;
      if (!response.ok || !body?.repairNumber || !body?.invoice) {
        setMessage(body?.message || "The repair could not be saved.");
        setSubmitting(false);
        return;
      }
      setCreated(body);
    } catch {
      setMessage("The repair could not be saved.");
      setSubmitting(false);
    }
  }

  if (created) {
    return (
      <section className="admin-panel-card repair-created">
        <h2>Repair created</h2>
        <p>Source: Walk-in</p>
        <p className="repair-tracking-id">{created.repairNumber}</p>
        <p>{emailNotes[created.emailStatus]}</p>
        <RepairShareActions repairNumber={created.repairNumber} phone={created.phone} trackingUrl={created.trackingUrl} />
        <p><a href={`/admin/repairs/${created.repairId}`}>Open this repair</a></p>
        <p>The customer can follow the same status updates on the tracking page.</p>
        <div className="admin-form-actions">
          <button
            className="admin-primary"
            type="button"
            onClick={() => {
              setCreated(null);
              setSubmitting(false);
              setModel("");
              setIssue("");
              setSelectedServices([services[0]]);
            }}
          >
            Create another repair
          </button>
          <PrintInvoiceButton invoice={created.invoice} label="Print repair" />
        </div>
      </section>
    );
  }

  return (
    <form className="admin-form admin-repair-create" onSubmit={submit}>
      {message ? <p className="admin-notice admin-notice-error" role="alert">{message}</p> : null}
      <input type="hidden" name="customerMode" value={customerMode} />
      <input type="hidden" name="saveCustomer" value={customerMode === "new" && saveCustomer ? "1" : "0"} />
      <input type="hidden" name="storeCustomerId" value={customerId} />
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="phone" value={phone} />
      <input type="hidden" name="email" value={email} />
      <CustomerChoice
        mode={customerMode}
        onMode={(next) => {
          setCustomerMode(next);
          setCustomerId("");
          if (next === "new") setSaveCustomer(true);
        }}
        selectedId={customerId}
        onSelect={(customer) => {
          setCustomerId(customer?.id ?? "");
          if (!customer) return;
          setName(customer.name);
          setPhone(customer.phone ?? "");
          setEmail(customer.email ?? "");
        }}
        name={name}
        phone={phone}
        email={email}
        onName={setName}
        onPhone={setPhone}
        onEmail={setEmail}
        phoneRequired
        nameRequired
        saveCustomer={saveCustomer}
        onSaveCustomer={setSaveCustomer}
      />
      <section className="admin-workflow-section">
      <h2>Repair details</h2>
      <p className="admin-help">Describe the device and the work required.</p>
      <div className="admin-form-grid">
        <label>Device
          <select name="device" value={device} onChange={(event) => {
            const next = event.target.value as DeviceType;
            setDevice(next);
            setBrand(brandsByDevice[next][0]);
          }}>
            {deviceTypes.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label>Brand
          <select name="brand" value={brand} onChange={(event) => setBrand(event.target.value)}>
            {brands.map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label>Model<input name="model" required maxLength={100} value={model} onChange={(event) => setModel(event.target.value)} placeholder="iPhone 14, or Not sure" /></label>
        <ServiceMultiSelect
          options={services}
          value={selectedServices}
          onChange={setSelectedServices}
        />
        <label className="field-wide">Description<textarea name="issue" required minLength={10} maxLength={500} rows={4} value={issue} onChange={(event) => setIssue(event.target.value)} placeholder="Describe the problem in at least 10 characters." /></label>
        <label className="field-wide">Notes<textarea name="customerNote" maxLength={500} rows={3} placeholder="Optional" /></label>
        <label>Photo<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" /></label>
      </div>
      </section>
      <div className="admin-form-actions">
        <span className="admin-blocked-submit" onClick={notifyRepairBlock}>
          <button className="admin-primary" type="submit" disabled={!canCreate}>{submitting ? "Saving repair…" : "Create repair"}</button>
        </span>
      </div>
    </form>
  );
}
