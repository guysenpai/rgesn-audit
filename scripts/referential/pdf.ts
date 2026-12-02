// Reads the official PDF with `pdftotext -layout` (ADR-002 D2).
import { spawnSync } from "node:child_process";

/** The only poppler version allowed to regenerate docs/rgesn/rgesn-2024.json. */
export const REFERENCE_POPPLER = "26.10.0";

/** The footer of a page. Spacing is free: another poppler may space it differently. */
export const FOOTER = /^\s*Page\s+\d+\s+sur\s+\d+\s*$/;

function pdftotext(args: string[]): { stdout: string; stderr: string } | null {
  const result = spawnSync("pdftotext", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.error) {
    if ((result.error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw result.error;
  }
  if (result.status !== 0) throw new Error(`pdftotext ${args.join(" ")} failed: ${result.stderr.trim()}`);
  return { stdout: result.stdout, stderr: result.stderr };
}

/** Installed poppler version, or null when pdftotext is not installed. */
export function popplerVersion(): string | null {
  const result = pdftotext(["-v"]);
  if (result === null) return null;
  return /version (\d+(?:\.\d+)+)/.exec(result.stderr + result.stdout)?.[1] ?? null;
}

/** `skip` option for tests that parse the PDF layout: false with the reference poppler, else the reason. */
export function skipUnlessReferencePoppler(): string | false {
  const version = popplerVersion();
  return version === REFERENCE_POPPLER ? false : `requires pdftotext ${REFERENCE_POPPLER} (found ${version ?? "none"})`;
}

/** Text of every page, in layout mode. Index 0 is page 1. */
export function readPdfPages(pdfPath: string): string[] {
  const result = pdftotext(["-layout", pdfPath, "-"]);
  if (result === null) throw new Error("pdftotext not found: install poppler-utils");
  const pages = result.stdout.split("\f");
  if (pages.at(-1) === "") pages.pop(); // pdftotext ends every page, the last one included, with a form feed
  return pages;
}
