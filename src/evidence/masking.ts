import { createHmac } from "node:crypto";

export const HEADER_WHITELIST: readonly string[] = ["age", "cache-control", "content-encoding", "content-length", "content-type", "expires", "vary"];

const ID_SHAPES: readonly RegExp[] = [
  /^\d+$/,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^[0-9a-f]{16,}$/i,
  /^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/,
  /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/,
];

/** First 8 hex characters of HMAC-SHA256(key, value): the same value gives the same token within one run only. */
export function createTokenizer(key: Buffer): (value: string) => string {
  return (value) => createHmac("sha256", key).update(value).digest("hex").slice(0, 8);
}

// null when the percent-encoding is ill-formed (a lone "%", a truncated UTF-8 sequence).
function decode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

/** Throws on a string that URL cannot parse; the caller decides what to do with it. */
export function maskUrl(raw: string, tokenize: (value: string) => string): { url: string; jetons: string[] } {
  const parsed = new URL(raw);
  const jetons: string[] = [];
  // Built by hand: a URL object would percent-encode the braces of {id}. URL's own path and search keep percent-encoding as written.
  const mask = (value: string) => {
    jetons.push(tokenize(value));
  };

  const path = parsed.pathname
    .split("/")
    .map((segment) => {
      const decoded = decode(segment);
      // An undecodable segment cannot be tested for shape, so it is hidden rather than let through.
      if (decoded !== null && !ID_SHAPES.some((shape) => shape.test(decoded))) return segment;
      mask(decoded ?? segment);
      return "{id}";
    })
    .join("/");

  const query = parsed.search
    .slice(1)
    .split("&")
    .map((pair) => {
      const equals = pair.indexOf("=");
      if (equals === -1 || equals === pair.length - 1) return pair;
      const value = pair.slice(equals + 1);
      mask(decode(value.replaceAll("+", " ")) ?? value);
      return `${pair.slice(0, equals)}={v}`;
    })
    .join("&");

  return { url: `${parsed.protocol}//${parsed.host}${path}${parsed.search ? `?${query}` : ""}`, jetons };
}

export function maskHeaders(raw: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(raw).map(([name, value]) => [name.toLowerCase(), value] as const).filter(([name]) => HEADER_WHITELIST.includes(name)));
}

/** Indexes of the canaries that appear in the text, as written or percent-encoded, in any case. */
export function findCanaries(text: string, canaries: readonly string[]): number[] {
  const haystack = text.toLowerCase();
  return canaries.flatMap((canary, index) =>
    haystack.includes(canary.toLowerCase()) || haystack.includes(encodeURIComponent(canary).toLowerCase()) ? [index] : [],
  );
}
