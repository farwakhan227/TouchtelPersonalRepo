"use client";

import { useState } from "react";
import { normalizeAppleCasing } from "@/lib/catalog/product-title";

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function ProductNameSlug({ defaultName = "", defaultSlug = "" }: { defaultName?: string; defaultSlug?: string }) {
  const [name, setName] = useState(defaultName);
  const [slug, setSlug] = useState(defaultSlug);
  const [slugEdited, setSlugEdited] = useState(defaultSlug.length > 0);

  return (
    <>
      <label>
        Name
        <input
          name="name"
          required
          maxLength={200}
          value={name}
          placeholder="Used iPhone 14 128GB Blue (Unlocked)"
          onChange={(event) => {
            const nextName = event.target.value;
            setName(nextName);
            if (!slugEdited) setSlug(slugify(nextName));
          }}
          onBlur={() => {
            const normalized = normalizeAppleCasing(name);
            if (normalized !== name) {
              setName(normalized);
              if (!slugEdited) setSlug(slugify(normalized));
            }
          }}
        />
        <small>
          For goods, use the condition checkbox below plus storage/colour when needed (e.g. Used iPhone 14 128GB Blue). For services, uncheck it. Use iPhone / Pro Max casing.
        </small>
      </label>
      <label>
        Slug
        <input
          name="slug"
          required
          maxLength={80}
          value={slug}
          placeholder="Generated from the product name"
          onChange={(event) => {
            setSlugEdited(true);
            setSlug(event.target.value);
          }}
        />
      </label>
    </>
  );
}
