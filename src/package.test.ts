// The package as another project installs it: the compiled command, the files it ships, what a configuration file imports.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Each child is killed after CHILD_MS; each test and hook waits longer, so that a child that hangs fails with its own message.
const CHILD_MS = 120_000;
const directories: string[] = [];
after(() => { for (const directory of directories) rmSync(directory, { recursive: true, force: true }); });
const temporary = () => { const directory = mkdtempSync(join(tmpdir(), "rgesn-audit-")); directories.push(directory); return directory; };

function npm(args: string[]): string {
  const done = spawnSync("npm", args, { encoding: "utf8", timeout: CHILD_MS });
  assert.equal(done.status, 0, `npm ${args.join(" ")}: ${done.error ?? done.stderr}`);
  return done.stdout;
}

// A file an earlier build left (its source since removed or renamed) would ship with the package.
const STALE = "dist/left-by-an-earlier-build.js";
before(() => {
  mkdirSync("dist", { recursive: true });
  writeFileSync(STALE, "");
  npm(["run", "build"]);
}, { timeout: 2 * CHILD_MS });

test("the build starts from an empty dist", () => {
  assert.ok(!existsSync(STALE));
});

test("the compiled command replays a set from any folder, its data and its version found, and prints what the sources print", { timeout: 3 * CHILD_MS }, () => {
  assert.ok(readFileSync("dist/rgesn-audit.js", "utf8").startsWith("#!/usr/bin/env node\n"));
  const elsewhere = temporary();
  const replayWith = (entry: string) => spawnSync(process.execPath, [resolve(entry), "replay", "--set", resolve("test/sets/witness"), "--out", elsewhere],
    { cwd: elsewhere, encoding: "utf8", timeout: CHILD_MS });
  const compiled = replayWith("dist/rgesn-audit.js");
  assert.deepEqual([compiled.status, compiled.stderr], [0, ""], String(compiled.error));
  const lines = compiled.stdout.trimEnd().split("\n");
  assert.deepEqual(lines.map((line) => line.split("  ")[0]).slice(0, 4), ["1.3", "3.3", "6.2", "6.3"]);
  assert.equal(lines.length, 6); // the four criteria, then the evaluation and the report, named by the evaluation id
  assert.equal(compiled.stdout, replayWith("src/rgesn-audit.ts").stdout);
});

test("the package ships the command, the entry of exports and its types, the two data files and package.json, and nothing of the repository's own", { timeout: 2 * CHILD_MS }, () => {
  const { bin, exports } = JSON.parse(readFileSync("package.json", "utf8"));
  assert.deepEqual({ bin, exports }, { bin: { "rgesn-audit": "dist/rgesn-audit.js" }, exports: { ".": { types: "./dist/index.d.ts", default: "./dist/index.js" } } });
  const [{ files }] = JSON.parse(npm(["pack", "--dry-run", "--json"])) as [{ files: { path: string }[] }];
  const paths = files.map(({ path }) => path);
  for (const path of ["dist/rgesn-audit.js", "dist/index.js", "dist/index.d.ts", "docs/rgesn/rgesn-2024.json", "docs/rgesn-mapping.json", "package.json"]) assert.ok(paths.includes(path), path);
  const unwanted = /\.test\.|^src\/|^dist\/testing\/|^witness\/|^scripts\/|^test\/|^docs\/adr\/|^docs\/superpowers\/|\.pdf$|\.xlsx$|^\.github\//;
  assert.deepEqual(paths.filter((path) => unwanted.test(path)), []);
});

test("the compiled entry exports defineAudit, as src/index.ts does, and nothing else", async () => {
  const [compiled, source] = await Promise.all([import(pathToFileURL(resolve("dist/index.js")).href), import("./index.ts")]);
  assert.deepEqual(Object.keys(compiled), ["defineAudit"]);
  assert.deepEqual(Object.keys(source), ["defineAudit"]);
});

test("packing builds the package through prepare: with no dist at all, the command is packed", { timeout: 2 * CHILD_MS }, () => {
  rmSync("dist", { recursive: true, force: true });
  const [{ files }] = JSON.parse(npm(["pack", "--dry-run", "--json"])) as [{ files: { path: string }[] }];
  assert.ok(files.some(({ path }) => path === "dist/rgesn-audit.js"));
});
