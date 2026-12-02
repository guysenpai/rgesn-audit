import { createHmac } from "node:crypto";

export const HEADER_WHITELIST: readonly string[] = ["age", "cache-control", "content-encoding", "content-length", "content-type", "expires", "vary"];

const ID_SHAPES: readonly RegExp[] = [
  /^\d+$/,
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^[0-9a-f]{16,}$/i,
  /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/,
];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// No address is longer (RFC 5321). The cap also bounds the regex, which backtracks quadratically on a hostile value.
const MAX_EMAIL_LENGTH = 254;
const isIdShaped = (text: string) => ID_SHAPES.some((shape) => shape.test(text)) || (text.length <= MAX_EMAIL_LENGTH && EMAIL.test(text));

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

/** Throws an Error that carries nothing of the input when it is not an http(s) URL: the message is all a caller may log. */
export function maskUrl(raw: string, tokenize: (value: string) => string): { url: string; jetons: string[] } {
  const parsed = URL.canParse(raw) ? new URL(raw) : null;
  if (parsed === null || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) throw new Error("not an http(s) URL");
  const jetons: string[] = [];

  // An undecodable text cannot be tested for shape, so it is hidden rather than let through.
  const maskId = (text: string) => {
    const decoded = decode(text);
    if (decoded !== null && !isIdShaped(decoded)) return text;
    jetons.push(tokenize(decoded ?? text));
    return "{id}";
  };
  // A query parameter or a path parameter: the name is kept unless it is id-shaped, a non-empty value is replaced.
  // "+" is a space in a query (form encoding) and a literal character in a path.
  const maskPair = (pair: string, plusIsSpace: boolean) => {
    const equals = pair.indexOf("=");
    const name = equals === -1 ? pair : pair.slice(0, equals);
    const value = pair.slice(name.length + 1);
    const shownName = maskId(name);
    if (value === "") return shownName + pair.slice(name.length);
    jetons.push(tokenize(decode(plusIsSpace ? value.replaceAll("+", " ") : value) ?? value));
    return `${shownName}={v}`;
  };
  const maskSegment = (segment: string) => {
    const whole = maskId(segment);
    if (whole !== segment || !segment.includes(";")) return whole;
    const [head = "", ...parameters] = segment.split(";");
    return [maskId(head), ...parameters.map((parameter) => maskPair(parameter, false))].join(";");
  };

  // Built by hand: a URL object would percent-encode the braces of {id}. URL's own path and search keep percent-encoding as written.
  const path = parsed.pathname.split("/").map(maskSegment).join("/");
  const query = parsed.search.slice(1).split("&").map((pair) => maskPair(pair, true)).join("&");
  return { url: `${parsed.protocol}//${parsed.host}${path}${parsed.search ? `?${query}` : ""}`, jetons };
}

export function maskHeaders(raw: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(raw).map(([name, value]) => [name.toLowerCase(), value] as const).filter(([name]) => HEADER_WHITELIST.includes(name)));
}

// Each run of %XX is decoded as UTF-8 when valid and left as written otherwise: never throws, whatever the text.
const decodeLeniently = (text: string) => text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => decode(run) ?? run);

/** Indexes of the canaries that appear in the text, in any case, as written, percent-decoded, or percent-decoded with + read as a space. */
export function findCanaries(text: string, canaries: readonly string[]): number[] {
  const decoded = decodeLeniently(text);
  const haystacks = [text, decoded, decoded.replaceAll("+", " ")].map((form) => form.toLowerCase());
  return canaries.flatMap((canary, index) => (haystacks.some((haystack) => haystack.includes(canary.toLowerCase())) ? [index] : []));
}
