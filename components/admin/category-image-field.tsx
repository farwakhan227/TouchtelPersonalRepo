"use client";

import { useState, type ChangeEvent } from "react";

export function CategoryImageField({ currentUrl }: { currentUrl?: string | null }) {
  const [preview, setPreview] = useState(currentUrl || "");

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPreview(URL.createObjectURL(file));
  }

  return (
    <label>
      Category image
      {preview ? <img className="admin-category-preview" src={preview} alt="Category image preview" /> : <span className="admin-help">No image yet. The public site uses the existing placeholder until you upload one.</span>}
      <input name="image" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={choose} />
    </label>
  );
}
