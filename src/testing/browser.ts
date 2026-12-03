// Whether the tests that need a browser can run. Imported by tests only.
import { existsSync } from "node:fs";
import { chromium } from "playwright";

/** false when Chromium is installed; otherwise the reason to skip. Throws at import when CONSTAT_REQUIRE_BROWSER is "1" and Chromium is missing. */
export const SKIP_BROWSER: string | false = existsSync(chromium.executablePath()) ? false : "Chromium is not installed: run npx playwright install chromium";
if (SKIP_BROWSER && process.env.CONSTAT_REQUIRE_BROWSER === "1") throw new Error(SKIP_BROWSER);
