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

// Each run of %XX is decoded as UTF-8 when valid, and otherwise left as written or read byte by byte as Latin-1: never throws, whatever the text.
// A chain %2525…41 is one escape encoded once per 25: it is collapsed to %41 first, or each round would peel one 25 off a long chain.
const asWritten = (run: string) => run;
const latin1 = (run: string) => run.replace(/%([0-9a-f]{2})/gi, (_escape, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
const decodeRuns = (text: string, invalid: (run: string) => string) => text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => decode(run) ?? invalid(run));
const decodeOnce = (text: string) => decodeRuns(text.replace(/%(?:25)+(?=[0-9a-f]{2})/gi, "%"), latin1);

// A bound, not "until it stops changing": a text such as %4%3%3…%31 loses one escape per round, and its cost would grow with the
// square of its length. A canary encoded more times than this is not found.
const DECODING_ROUNDS = 5;
function decodeRepeatedly(text: string): string {
  let current = text;
  for (let round = 0; round < DECODING_ROUNDS; round++) current = decodeOnce(current);
  return current;
}

// As written too: a combining mark after a canary composes with its last letter, or reorders, in either normal form.
const NORMAL_FORMS = ["NFC", "NFD"] as const;

// Normalizing reorders a run of combining marks in a time that grows with the square of its length. No real text, and no canary,
// holds a run of more than 30 (the Stream-Safe Text Format of UAX #15): a longer run is left as written, the text around it is normalized.
// A run is matched from its first mark only, so that it is read once whatever its length, and its end is found without a quantifier.
export const MAX_MARK_RUN = 30;
const LONG_RUN_START = new RegExp(`(?<!\\p{M})\\p{M}{${MAX_MARK_RUN + 1}}`, "gu");
const NOT_A_MARK = /\P{M}/gu;
// No combining mark is below U+0300: a text without such a character, the usual line, is not scanned (the scan costs more than the rest).
const MAY_HOLD_A_MARK = /[^\x00-\u02ff]/;

/** Whether the text holds a run of more than MAX_MARK_RUN combining marks: no real text does. */
export const holdsLongMarkRun = (text: string) => MAY_HOLD_A_MARK.test(text) && text.search(LONG_RUN_START) !== -1;

// The text cut at its runs of more than 30 marks: each piece between them, followed by the run after it ("" after the last piece).
function cutAtLongRuns(text: string): [piece: string, run: string][] {
  if (!MAY_HOLD_A_MARK.test(text)) return [[text, ""]];
  const cut: [string, string][] = [];
  let from = 0;
  for (const { index } of text.matchAll(LONG_RUN_START)) {
    NOT_A_MARK.lastIndex = index;
    const end = NOT_A_MARK.exec(text)?.index ?? text.length;
    cut.push([text.slice(from, index), text.slice(index, end)]);
    from = end;
  }
  cut.push([text.slice(from), ""]);
  return cut;
}

// null when the text has no UTF-8 form (a lone surrogate).
function encode(text: string): string | null {
  try {
    return encodeURIComponent(text);
  } catch {
    return null;
  }
}

/**
 * Indexes of the canaries that appear in the text, in any case, as written or in either Unicode normal form (a run of more than 30
 * combining marks kept as written): the text as written, percent-decoded once (an invalid run left as written or read as Latin-1: a
 * canary may hold an escape itself), percent-decoded five times (a chain %2525…41 is one round), and each decoding with + read as a
 * space. The canary percent-encoded is also looked up in the text as written: an invalid escape next to it spoils the decoding of its
 * run. What an earlier version found, this one finds (masking.test.ts holds those versions), with two exceptions: a canary percent-encoded
 * more than five times, and a canary that only normalizing a run of more than 30 combining marks would bring out.
 */
export function findCanaries(text: string, canaries: readonly string[]): number[] {
  const decoded = [decodeRuns(text, asWritten), decodeRuns(text, latin1), decodeRepeatedly(text)];
  const forms = [text, ...decoded.flatMap((form) => [form, form.replaceAll("+", " ")])].map((form) => form.toLowerCase());
  const cuts = forms.map(cutAtLongRuns);
  const haystacks = [forms, ...NORMAL_FORMS.map((normal) => cuts.map((cut) => cut.map(([piece, run]) => piece.normalize(normal) + run).join("")))];
  return canaries.flatMap((canary, index) => {
    const needle = canary.toLowerCase();
    const needles = [needle, ...NORMAL_FORMS.map((normal) => needle.normalize(normal))];
    const encoded = encode(canary)?.toLowerCase();
    const found = haystacks.some((group, rank) => group.some((haystack) => haystack.includes(needles[rank]!)))
      || (encoded !== undefined && [encoded, encoded.replaceAll("%20", "+")].some((form) => forms[0]!.includes(form)));
    return found ? [index] : [];
  });
}
