// The entry point of `npm run witness`: nothing else listens when server.ts is imported.
import { startWitness } from "./server.ts";

const port = process.env.PORT ?? "8787";
if (/^\d+$/.test(port) && Number(port) <= 65535) {
  console.log((await startWitness(Number(port))).url);
} else {
  console.error(`PORT must be an integer from 0 to 65535, got ${JSON.stringify(port)}`);
  process.exitCode = 1;
}
