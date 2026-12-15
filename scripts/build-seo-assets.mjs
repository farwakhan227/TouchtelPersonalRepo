import sharp from "sharp";
import fs from "node:fs";

const heroSrc = "public/assets/hero-repair-devices.png";
await sharp(heroSrc).webp({ quality: 78 }).toFile("public/assets/hero-repair-devices.webp");
console.log(
  "hero",
  fs.statSync(heroSrc).size,
  "->",
  fs.statSync("public/assets/hero-repair-devices.webp").size,
);

const width = 1200;
const height = 630;
const logo = await sharp("public/assets/logo.png")
  .resize({ width: 420, withoutEnlargement: true })
  .png()
  .toBuffer();

const svg = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="55%" stop-color="#f7f8fa"/>
      <stop offset="100%" stop-color="#ffe8eb"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>
  <rect x="0" y="0" width="14" height="630" fill="#bd0011"/>
  <text x="72" y="340" font-family="Arial, Helvetica, sans-serif" font-size="48" font-weight="800" fill="#191c20">Cell Phone &amp; Laptop Repair</text>
  <text x="72" y="400" font-family="Arial, Helvetica, sans-serif" font-size="48" font-weight="800" fill="#bd0011">in Scarborough</text>
  <text x="72" y="470" font-family="Arial, Helvetica, sans-serif" font-size="24" fill="#505966">TouchTel – Fix Your Phone · Steeles Ave E</text>
  <text x="72" y="520" font-family="Arial, Helvetica, sans-serif" font-size="22" fill="#68717d">(416) 291-9800 · support@touchtel.ca</text>
</svg>`);

await sharp(svg)
  .composite([{ input: logo, left: 72, top: 70 }])
  .png()
  .toFile("public/assets/og-share.png");

await sharp("public/assets/og-share.png").webp({ quality: 85 }).toFile("public/assets/og-share.webp");
const og = await sharp("public/assets/og-share.png").metadata();
console.log("og", og.width, "x", og.height, fs.statSync("public/assets/og-share.png").size);
