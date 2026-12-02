// Development command: regenerates docs/rgesn/rgesn-2024.json. Run with `npm run extract:referential`.
import { writeFileSync } from "node:fs";
import { extractReferential, PATHS, renderReferential } from "./build.ts";

const { referential, errors } = extractReferential();
if (referential === null) {
  for (const error of errors) console.error(error);
  process.exit(1);
}
writeFileSync(PATHS.referential, renderReferential(referential));
console.log(`wrote ${PATHS.referential} (${referential.criteres.length} criteria)`);
