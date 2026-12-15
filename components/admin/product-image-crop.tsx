"use client";

import {
  clampImageOffset,
  cropSourceRect,
  croppedUploadName,
  imageCoverScale,
  outputCropSize,
  PRODUCT_CARD_RATIO,
} from "@/lib/catalog/image-crop";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const FRAME = 320;
const MAX_BYTES = 5 * 1024 * 1024;

function uploadMime(file: File) {
  const type = file.type.toLowerCase();
  if (type === "image/jpeg" || type === "image/png" || type === "image/webp") return type;
  const name = file.name.toLowerCase();
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

export function ProductImageCrop({
  file,
  position,
  onConfirm,
  onCancel,
}: {
  file: File;
  position?: string;
  onConfirm: (file: File) => void;
  onCancel: () => void;
}) {
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      const scale = imageCoverScale(width, height, FRAME, FRAME);
      setNatural({ width, height });
      setOffset({
        x: clampImageOffset((FRAME - width * scale) / 2, width * scale, FRAME),
        y: clampImageOffset((FRAME - height * scale) / 2, height * scale, FRAME),
      });
      setPreviewUrl(url);
    };
    image.onerror = () => setFailed("This image could not be opened.");
    image.src = url;
    return () => {
      URL.revokeObjectURL(url);
      imageRef.current = null;
    };
  }, [file]);

  const cover = imageCoverScale(natural.width, natural.height, FRAME, FRAME);
  const scale = cover * zoom;
  const displayWidth = natural.width * scale;
  const displayHeight = natural.height * scale;

  function moveZoom(nextZoom: number) {
    const nextScale = cover * nextZoom;
    setOffset((current) => {
      const previous = cover * zoom;
      const centerX = (FRAME / 2 - current.x) / previous;
      const centerY = (FRAME / 2 - current.y) / previous;
      return {
        x: clampImageOffset(FRAME / 2 - centerX * nextScale, natural.width * nextScale, FRAME),
        y: clampImageOffset(FRAME / 2 - centerY * nextScale, natural.height * nextScale, FRAME),
      };
    });
    setZoom(nextZoom);
  }

  function pointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!previewUrl) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY, originX: offset.x, originY: offset.y };
  }

  function pointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    setOffset({
      x: clampImageOffset(drag.originX + event.clientX - drag.x, displayWidth, FRAME),
      y: clampImageOffset(drag.originY + event.clientY - drag.y, displayHeight, FRAME),
    });
  }

  async function confirm() {
    const image = imageRef.current;
    if (!image || busy) return;
    setBusy(true);
    setFailed("");
    const mime = uploadMime(file);
    const source = cropSourceRect({
      offsetX: offset.x,
      offsetY: offset.y,
      scale,
      frameWidth: FRAME,
      frameHeight: FRAME / PRODUCT_CARD_RATIO,
      imageWidth: natural.width,
      imageHeight: natural.height,
    });
    const output = outputCropSize(source.width, source.height);
    const canvas = document.createElement("canvas");
    canvas.width = output.width;
    canvas.height = output.height;
    const context = canvas.getContext("2d");
    if (!context) {
      setFailed("This image could not be cropped.");
      setBusy(false);
      return;
    }
    if (mime === "image/jpeg") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.imageSmoothingQuality = "high";
    context.drawImage(image, source.x, source.y, source.width, source.height, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92));
    if (!blob) {
      setFailed("This image could not be cropped. Use a JPEG, PNG, or WebP file.");
      setBusy(false);
      return;
    }
    if (blob.size > MAX_BYTES) {
      setFailed("The cropped image is larger than 5 MB. Zoom in or choose a smaller photo.");
      setBusy(false);
      return;
    }
    onConfirm(new File([blob], croppedUploadName(file.name, mime), { type: mime, lastModified: Date.now() }));
  }

  return createPortal(
    <div className="admin-crop" role="dialog" aria-modal="true" aria-labelledby="product-crop-title">
      <div className="admin-crop-panel">
        <h2 id="product-crop-title">Crop image</h2>
        <p>{position ? `${position} · ` : ""}Drag to reposition. The square matches the product card.</p>
        {failed ? <p className="admin-notice admin-notice-error" role="alert">{failed}</p> : null}
        <div
          className="admin-crop-frame"
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={() => { dragRef.current = null; }}
          onPointerCancel={() => { dragRef.current = null; }}
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Crop preview"
              draggable={false}
              style={{ left: offset.x, top: offset.y, width: displayWidth, height: displayHeight }}
            />
          ) : null}
        </div>
        <label>Zoom
          <input type="range" min={1} max={3} step={0.01} value={zoom} disabled={!previewUrl || busy} onChange={(event) => moveZoom(Number(event.target.value))} />
        </label>
        <div className="admin-form-actions">
          <button className="admin-primary" type="button" disabled={!previewUrl || busy} onClick={() => void confirm()}>{busy ? "Cropping…" : "Use image"}</button>
          <button className="admin-quiet" type="button" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
