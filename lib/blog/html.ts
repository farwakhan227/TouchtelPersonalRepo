const ALLOWED = new Set(["p", "br", "strong", "em", "u", "h2", "h3", "ul", "ol", "li", "a", "blockquote"]);
const RENAME: Record<string, string> = { b: "strong", i: "em", div: "p", h1: "h2", h4: "h3" };
const MAX_HTML_LENGTH = 100_000;

function codePoint(code: number) {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return null;
  if (code >= 0xd800 && code <= 0xdfff) return null;
  if (code < 32 && code !== 9 && code !== 10 && code !== 13) return null;
  return String.fromCodePoint(code);
}

function decodeText(value: string) {
  let current = value;
  for (let pass = 0; pass < 4; pass += 1) {
    const next = current.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, body: string) => {
      const token = body.toLowerCase();
      if (token === "amp") return "&";
      if (token === "lt") return "<";
      if (token === "gt") return ">";
      if (token === "quot") return '"';
      if (token === "apos") return "'";
      if (token === "nbsp") return "\u00a0";
      if (token.startsWith("#x")) return codePoint(Number.parseInt(token.slice(2), 16)) ?? entity;
      if (token.startsWith("#")) return codePoint(Number.parseInt(token.slice(1), 10)) ?? entity;
      return entity;
    });
    if (next === current) break;
    current = next;
  }
  return current;
}

function escapeText(value: string) {
  return decodeText(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttribute(value: string) {
  return escapeText(value).replace(/"/g, "&quot;");
}

export function safeBlogHref(raw: string) {
  const href = raw.trim().replace(/[\u0000-\u001F\s]+/g, "");
  if (!href || href.startsWith("//")) return null;
  if (href.startsWith("/") && !href.startsWith("//")) return href.slice(0, 500);
  try {
    const url = new URL(href);
    if (url.protocol !== "http:" && url.protocol !== "https:" && url.protocol !== "mailto:") return null;
    return url.toString().slice(0, 500);
  } catch {
    return null;
  }
}

function tagName(raw: string) {
  const name = raw.toLowerCase();
  return RENAME[name] ?? name;
}

export function sanitizeBlogHtml(input: string) {
  const source = String(input ?? "")
    .replace(/\0/g, "")
    .replace(/<\s*(script|style|iframe|object|embed|noscript)\b[^>]*>[\s\S]*?(?:<\s*\/\s*\1\s*>|$)/gi, "")
    .slice(0, MAX_HTML_LENGTH);
  let index = 0;
  let html = "";
  const stack: string[] = [];

  while (index < source.length) {
    const open = source.indexOf("<", index);
    if (open === -1) {
      html += escapeText(source.slice(index));
      break;
    }
    html += escapeText(source.slice(index, open));
    const close = source.indexOf(">", open);
    if (close === -1) break;
    let token = source.slice(open + 1, close).trim();
    index = close + 1;
    if (!token || token.startsWith("!") || token.startsWith("?")) continue;

    const closing = token.startsWith("/");
    if (closing) token = token.slice(1).trim();
    if (token.endsWith("/")) token = token.slice(0, -1).trim();
    const space = token.search(/[\s/]/);
    const name = tagName(space === -1 ? token : token.slice(0, space));
    if (!ALLOWED.has(name)) continue;

    if (closing) {
      const found = stack.lastIndexOf(name);
      if (found === -1) continue;
      while (stack.length > found) {
        const openName = stack.pop();
        if (openName) html += `</${openName}>`;
      }
      continue;
    }

    if (name === "br") {
      html += "<br>";
      continue;
    }

    if (name === "a") {
      const match = token.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i);
      const href = safeBlogHref(match?.[1] ?? match?.[2] ?? match?.[3] ?? "");
      if (!href) continue;
      html += `<a href="${escapeAttribute(href)}">`;
      stack.push("a");
      continue;
    }

    html += `<${name}>`;
    stack.push(name);
  }

  while (stack.length > 0) {
    const openName = stack.pop();
    if (openName) html += `</${openName}>`;
  }
  return html;
}

export function blogHtmlHasText(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim().length > 0;
}
