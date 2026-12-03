import { createHmac } from "node:crypto";

export const HEADER_WHITELIST: readonly string[] = ["age", "cache-control", "content-encoding", "content-length", "content-type", "expires", "vary"];

// Stricter than the list of ADR-001 D9. No nested quantifier: each shape fails in linear time on a hostile segment.
const ID_SHAPES: readonly RegExp[] = [
  /^\+?\d(?:[\d .\-_]*\d)?$/, // digits, with separators: numbers, phone numbers, dates
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  /^[0-9a-f]{16,}$/i,
  /^(?=[A-Za-z]*\d)[A-Za-z0-9]{16,}$/, // 16 letters and digits or more, one digit at least: IBAN, ULID, opaque tokens
  /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/,
];
const EXTENSION = /^[A-Za-z0-9]{1,5}$/;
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

  // An undecodable text cannot be tested for shape, so it is hidden rather than let through. An id followed by an extension,
  // as in /factures/4521.pdf, keeps its extension.
  const maskId = (text: string) => {
    const decoded = decode(text);
    if (decoded === null || isIdShaped(decoded)) {
      jetons.push(tokenize(decoded ?? text));
      return "{id}";
    }
    const dot = decoded.lastIndexOf(".");
    const stem = decoded.slice(0, dot), extension = decoded.slice(dot + 1);
    if (dot <= 0 || !EXTENSION.test(extension) || !isIdShaped(stem)) return text;
    jetons.push(tokenize(stem));
    return `{id}.${extension}`;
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

// Each run of %XX is decoded as UTF-8 when valid, and otherwise byte by byte as Latin-1: never throws, whatever the text.
// A chain %2525…41 is one escape encoded once per 25: it is collapsed to %41 first, or each round would peel one 25 off a long chain.
const latin1 = (run: string) => run.replace(/%([0-9a-f]{2})/gi, (_escape, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
const decodeRuns = (text: string) => text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => decode(run) ?? latin1(run));
const decodeOnce = (text: string) => decodeRuns(text.replace(/%(?:25)+(?=[0-9a-f]{2})/gi, "%"));

// Decoded until it stops changing: a canary encoded twice is found. A round that changes the text shortens it, so the loop ends;
// with the chains collapsed, a new escape left for the next round costs three characters per character, so the rounds are few.
function decodeFully(text: string): string {
  let current = text;
  for (let next = decodeOnce(current); next !== current; next = decodeOnce(current)) current = next;
  return current;
}

const NORMAL_FORMS = ["NFC", "NFD"] as const;

/**
 * Indexes of the canaries that appear in the text, in any case and either Unicode normal form: as written, percent-decoded once
 * (a canary may hold an escape itself), percent-decoded until it stops changing, and each decoding with + read as a space.
 */
export function findCanaries(text: string, canaries: readonly string[]): number[] {
  const forms = [text, ...[decodeRuns(text), decodeFully(text)].flatMap((decoded) => [decoded, decoded.replaceAll("+", " ")])].map((form) => form.toLowerCase());
  const haystacks = NORMAL_FORMS.map((normal) => forms.map((form) => form.normalize(normal)));
  return canaries.flatMap((canary, index) => {
    const needle = canary.toLowerCase();
    return NORMAL_FORMS.some((normal, rank) => haystacks[rank]!.some((haystack) => haystack.includes(needle.normalize(normal)))) ? [index] : [];
  });
}
