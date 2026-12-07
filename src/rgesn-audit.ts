#!/usr/bin/env node
// The entry point of the `rgesn-audit` command: nothing else runs when cli.ts is imported.
import { main } from "./cli.ts";
process.exitCode = await main(process.argv.slice(2));
