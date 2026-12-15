"use client";

import { ProductImageCrop } from "@/components/admin/product-image-crop";
import { useEffect, useRef, useState } from "react";

const ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
const MAX_IMAGES = 12;
const MAX_BYTES = 5 * 1024 * 1024;

type ExistingImage = {
  id: string;
  imageUrl: string;
  altText: string;
  isPrimary: boolean;
};

type ImageItem = {
  key: string;
  kind: "existing" | "new";
  id?: string;
  file?: File;
  preview: string;
  altText: string;
  isPrimary: boolean;
};

function withPrimary(items: ImageItem[]) {
  if (items.length === 0) return items;
  if (items.some((item) => item.isPrimary)) {
    let seen = false;
    return items.map((item) => {
      const isPrimary = item.isPrimary && !seen;
      if (isPrimary) seen = true;
      return { ...item, isPrimary };
    });
  }
  return items.map((item, index) => ({ ...item, isPrimary: index === 0 }));
}

export function ProductImages({ initial }: { initial: ExistingImage[] }) {
  const [items, setItems] = useState<ImageItem[]>(() =>
    withPrimary(
      initial.map((image) => ({
        key: image.id,
        kind: "existing" as const,
        id: image.id,
        preview: image.imageUrl,
        altText: image.altText,
        isPrimary: image.isPrimary,
      })),
    ),
  );
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<File[]>([]);
  const [adjustKey, setAdjustKey] = useState("");
  const [sources, setSources] = useState<Record<string, File>>({});
  const [openingKey, setOpeningKey] = useState("");
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    const form = rootRef.current?.closest("form");
    const input = fileRef.current;
    if (!form || !input) return;
    const syncFiles = () => {
      const transfer = new DataTransfer();
      for (const item of itemsRef.current) {
        if (item.file) transfer.items.add(item.file);
      }
      input.files = transfer.files;
    };
    form.addEventListener("submit", syncFiles);
    return () => form.removeEventListener("submit", syncFiles);
  }, []);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        if (item.preview.startsWith("blob:")) URL.revokeObjectURL(item.preview);
      }
    };
  }, []);

  const plan = items.map((item) =>
    item.kind === "existing"
      ? { kind: "existing", id: item.id, altText: item.altText, isPrimary: item.isPrimary, cropped: Boolean(item.file) }
      : { kind: "new", altText: item.altText, isPrimary: item.isPrimary },
  );

  function update(next: ImageItem[]) {
    setItems(withPrimary(next));
  }

  function addFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    const accepted: File[] = [];
    const rejected: string[] = [];
    let room = MAX_IMAGES - items.length - pending.length;
    for (const file of list) {
      if (room <= 0) {
        rejected.push("A product can have up to 12 images.");
        break;
      }
      const type = file.type.toLowerCase();
      const name = file.name.toLowerCase();
      const allowed = type === "image/jpeg" || type === "image/png" || type === "image/webp";
      if (!allowed || name.endsWith(".svg")) {
        rejected.push(`${file.name} must be a JPEG, PNG, or WebP image.`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        rejected.push(`${file.name} is larger than 5 MB.`);
        continue;
      }
      accepted.push(file);
      room -= 1;
    }
    if (accepted.length) setPending((current) => [...current, ...accepted]);
    setMessage(rejected[0] ?? "");
  }

  function acceptCrop(file: File, replaceKey = "") {
    if (replaceKey) {
      setItems((current) => withPrimary(current.map((item) => {
        if (item.key !== replaceKey) return item;
        if (item.preview.startsWith("blob:")) URL.revokeObjectURL(item.preview);
        return { ...item, file, preview: URL.createObjectURL(file) };
      })));
      setAdjustKey("");
      return;
    }
    setItems((current) => {
      if (current.length >= MAX_IMAGES) return current;
      return withPrimary([...current, {
        key: crypto.randomUUID(),
        kind: "new" as const,
        file,
        preview: URL.createObjectURL(file),
        altText: "",
        isPrimary: current.length === 0,
      }]);
    });
    setPending((current) => current.slice(1));
  }

  async function openCrop(item: ImageItem) {
    if (item.file || sources[item.key]) {
      setAdjustKey(item.key);
      return;
    }
    setOpeningKey(item.key);
    setMessage("");
    try {
      const response = await fetch(item.preview);
      if (!response.ok) throw new Error("load");
      const blob = await response.blob();
      const leaf = decodeURIComponent(item.preview.split("/").pop()?.split("?")[0] ?? "");
      const mime = blob.type === "image/png" || leaf.endsWith(".png")
        ? "image/png"
        : blob.type === "image/webp" || leaf.endsWith(".webp")
          ? "image/webp"
          : blob.type === "image/jpeg" || leaf.endsWith(".jpg") || leaf.endsWith(".jpeg")
            ? "image/jpeg"
            : "";
      if (!mime) {
        setMessage("This image must be a JPEG, PNG, or WebP file.");
        return;
      }
      const file = new File([blob], leaf.includes(".") ? leaf : `product.${mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg"}`, { type: mime });
      setSources((current) => ({ ...current, [item.key]: file }));
      setAdjustKey(item.key);
    } catch {
      setMessage("This image could not be opened for cropping.");
    } finally {
      setOpeningKey("");
    }
  }

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    update(next);
  }

  function remove(index: number) {
    const item = items[index];
    if (item?.preview.startsWith("blob:")) URL.revokeObjectURL(item.preview);
    update(items.filter((_, itemIndex) => itemIndex !== index));
  }

  const adjusting = items.find((item) => item.key === adjustKey);
  const cropFile = adjusting ? adjusting.file ?? sources[adjusting.key] : pending[0];

  return (
    <fieldset className="admin-specs admin-wide" ref={rootRef}>
      <legend>Images</legend>
      <input type="hidden" name="imagePlan" value={JSON.stringify(plan)} />
      <input ref={fileRef} type="file" name="uploads" accept={ACCEPT} multiple hidden />
      <p className="admin-image-help">Choose JPEG, PNG, or WebP images up to 5 MB. Crop a new or saved image before the product is saved. The first image is primary until you choose another.</p>
      {message ? (
        <p className="admin-notice admin-notice-error" role="alert">
          {message}
        </p>
      ) : null}
      {items.length > 0 ? (
        <div className="admin-image-grid">
          {items.map((item, index) => (
            <article className="admin-image-card" key={item.key}>
              <img src={item.preview} alt={item.altText || "Product image preview"} data-image-id={item.id ?? ""} data-primary={item.isPrimary ? "true" : "false"} />
              <label>
                Alt text
                <input
                  value={item.altText}
                  maxLength={160}
                  onChange={(event) => {
                    const next = [...items];
                    next[index] = { ...item, altText: event.target.value };
                    update(next);
                  }}
                />
              </label>
              <div className="admin-image-actions">
                <button className="admin-quiet" type="button" disabled={index === 0} onClick={() => move(index, -1)}>
                  Move up
                </button>
                <button className="admin-quiet" type="button" disabled={index === items.length - 1} onClick={() => move(index, 1)}>
                  Move down
                </button>
                <button
                  className="admin-quiet"
                  type="button"
                  aria-pressed={item.isPrimary}
                  onClick={() => update(items.map((entry, entryIndex) => ({ ...entry, isPrimary: entryIndex === index })))}
                >
                  {item.isPrimary ? "Primary" : "Make primary"}
                </button>
                <button className="admin-quiet" type="button" onClick={() => remove(index)}>
                  Remove
                </button>
                <button className="admin-quiet" type="button" disabled={openingKey === item.key} onClick={() => void openCrop(item)}>
                  {openingKey === item.key ? "Opening…" : "Crop/Edit"}
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p>No images yet.</p>
      )}
      <label className="admin-quiet admin-file-label">
        Add images
        <input
          type="file"
          accept={ACCEPT}
          multiple
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = "";
          }}
        />
      </label>
      {cropFile ? (
        <ProductImageCrop
          key={adjusting ? adjusting.key : `${cropFile.name}-${cropFile.size}-${cropFile.lastModified}`}
          file={cropFile}
          position={adjusting || pending.length < 2 ? undefined : `Image 1 of ${pending.length}`}
          onConfirm={(file) => acceptCrop(file, adjusting ? adjusting.key : "")}
          onCancel={() => {
            if (adjusting) setAdjustKey("");
            else setPending((current) => current.slice(1));
          }}
        />
      ) : null}
    </fieldset>
  );
}
