"use client";

import { canadianProvinces } from "@/lib/address/canada";

export function CanadianAddressFields({
  regionDefault = "",
  postalDefault = "",
  disabled = false,
  required = false,
  errors,
  onClear,
}: {
  regionDefault?: string;
  postalDefault?: string;
  disabled?: boolean;
  required?: boolean;
  errors?: { region?: string; postalCode?: string; country?: string };
  onClear?: (field: "region" | "postalCode" | "country") => void;
}) {
  return (
    <>
      <label hidden={disabled}>
        Province{required ? " *" : ""}
        <select
          name="region"
          autoComplete="address-level1"
          required={required}
          disabled={disabled}
          defaultValue={regionDefault}
          aria-invalid={errors?.region ? true : undefined}
          onChange={() => onClear?.("region")}
        >
          <option value="">Select a province</option>
          {canadianProvinces.map(([code, name]) => <option key={code} value={name}>{name}</option>)}
        </select>
        {errors?.region ? <span className="field-error">{errors.region}</span> : null}
      </label>
      <label hidden={disabled}>
        Postal code{required ? " *" : ""}
        <input
          name="postalCode"
          autoComplete="postal-code"
          required={required}
          disabled={disabled}
          maxLength={7}
          defaultValue={postalDefault}
          placeholder="M1V 5P6"
          aria-invalid={errors?.postalCode ? true : undefined}
          onChange={() => onClear?.("postalCode")}
        />
        {errors?.postalCode ? <span className="field-error">{errors.postalCode}</span> : null}
      </label>
      <label hidden={disabled}>
        Country{required ? " *" : ""}
        <select
          name="country"
          autoComplete="country-name"
          required={required}
          disabled={disabled}
          defaultValue="Canada"
          aria-invalid={errors?.country ? true : undefined}
          onChange={() => onClear?.("country")}
        >
          <option value="Canada">Canada</option>
        </select>
        {errors?.country ? <span className="field-error">{errors.country}</span> : null}
      </label>
    </>
  );
}
