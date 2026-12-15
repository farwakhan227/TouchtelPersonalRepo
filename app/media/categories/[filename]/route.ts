import { isSafeProductFilename } from "@/lib/catalog/image-rules";
import { readStorageFile } from "@/lib/server/storage";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CONTENT_TYPES = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
} as const;

export async function GET(_request: Request, context: { params: Promise<{ filename: string }> }) {
  const { filename } = await context.params;
  let decoded = filename;
  try {
    decoded = decodeURIComponent(filename);
  } catch {
    return new NextResponse(null, { status: 404 });
  }
  if (!isSafeProductFilename(decoded)) return new NextResponse(null, { status: 404 });
  const bytes = await readStorageFile("categories", [decoded]);
  const extension = decoded.slice(decoded.lastIndexOf(".") + 1);
  const contentType = extension === "jpg" || extension === "png" || extension === "webp" ? CONTENT_TYPES[extension] : null;
  if (!bytes || !contentType) return new NextResponse(null, { status: 404 });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "content-type": contentType,
      "cache-control": "public, max-age=86400",
      "content-disposition": "inline",
      "x-content-type-options": "nosniff",
    },
  });
}
