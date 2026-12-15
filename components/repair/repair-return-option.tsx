"use client";

import { canadianProvinces } from "@/lib/address/canada";
import { repairReturnChoice, STORE_PICKUP_RETURN } from "@/lib/repairs/return-option";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";

export function RepairReturnOption({
  repairNumber,
  shippingAddress,
  returnPath,
  saved = false,
  error = "",
}: {
  repairNumber: string;
  shippingAddress: string | null;
  returnPath: string;
  saved?: boolean;
  error?: string;
}) {
  const initial = repairReturnChoice(shippingAddress);
  const [choice, setChoice] = useState<"" | "pickup" | "shipping">(initial);
  const message = error === "invalid" ? "Add a complete Canadian shipping address, or leave this unset." : error ? "The return option could not be saved. Please try again." : "";

  return (
    <form className="repair-return" action="/api/repairs/return" method="post">
      <h2>Return / Delivery Option</h2>
      <p>Optional. You can leave this unset and decide later.</p>
      {saved ? <p className="repair-track-banner" role="status">Return option saved.</p> : null}
      {message ? <p className="repair-track-error" role="alert">{message}</p> : null}
      <input type="hidden" name="repairNumber" value={repairNumber} />
      <input type="hidden" name="next" value={returnPath} />
      <input type="hidden" name="returnOption" value={choice} />
      <div className="repair-return-options" role="group" aria-label="Return / Delivery Option">
        <button className={choice === "pickup" ? "selected" : ""} type="button" aria-pressed={choice === "pickup"} onClick={() => setChoice(choice === "pickup" ? "" : "pickup")}>
          <img src="/assets/icons/repair-form-pickup.png" alt="" aria-hidden="true" width={40} height={40} />
          <span><strong>Store Pickup</strong><small>Collect your device at our store</small></span>
          <CheckCircle2 className="repair-return-check" size={18} aria-hidden="true" />
        </button>
        <button className={choice === "shipping" ? "selected" : ""} type="button" aria-pressed={choice === "shipping"} onClick={() => setChoice(choice === "shipping" ? "" : "shipping")}>
          <img src="/assets/icons/repair-form-shipping.png" alt="" aria-hidden="true" width={40} height={40} />
          <span><strong>Shipping</strong><small>Add a return shipping address</small></span>
          <CheckCircle2 className="repair-return-check" size={18} aria-hidden="true" />
        </button>
      </div>
      {choice === "shipping" ? (
        <>
          {shippingAddress && shippingAddress !== STORE_PICKUP_RETURN ? <p>Saved address: {shippingAddress}</p> : null}
          <div className="repair-return-address">
          <label>Street address<input name="shipping-street" autoComplete="shipping address-line1" maxLength={200} /></label>
          <label>Apartment / suite / unit <span>(Optional)</span><input name="shipping-unit" autoComplete="shipping address-line2" maxLength={100} /></label>
          <label>City<input name="shipping-city" autoComplete="shipping address-level2" maxLength={100} /></label>
          <label>Province<select name="shipping-region" autoComplete="shipping address-level1" defaultValue=""><option value="">Select a province</option>{canadianProvinces.map(([code, name]) => <option key={code} value={name}>{name}</option>)}</select></label>
          <label>Postal code<input name="shipping-postalCode" autoComplete="shipping postal-code" maxLength={7} placeholder="M1V 5P6" /></label>
          <label>Country<select name="shipping-country" autoComplete="shipping country-name" defaultValue="Canada"><option value="Canada">Canada</option></select></label>
          </div>
        </>
      ) : null}
      <button className="button repair-return-save" type="submit">Save return option</button>
    </form>
  );
}
