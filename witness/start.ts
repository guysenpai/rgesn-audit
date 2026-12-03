// The entry point of `npm run witness`: nothing else listens when server.ts is imported.
import { startWitness } from "./server.ts";
console.log((await startWitness(8787)).url);
