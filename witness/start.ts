// The entry point of `npm run witness`: nothing else listens when server.ts is imported.
import { parsePort } from "./port.ts";
import { startWitness } from "./server.ts";

try {
  console.log((await startWitness(parsePort(process.env))).url);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error)); // one line: a bad PORT and a port that is taken end the same way
  process.exitCode = 1;
}
