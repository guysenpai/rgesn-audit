// `rgesn-audit auditer` and `rgesn-audit rejouer`: the command line of the audit and of the replay.
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { audit } from "./audit.ts";
import { isRealDate, REAL_DATE_HINT } from "./evidence/records.ts";
import { isHttpUrl } from "./journey/config.ts";
import { stateLabel } from "./report/markdown.ts";
import { type ReplayResult, replay, toolVersion } from "./replay.ts";

const REJOUER = "rejouer --jeu <dossier> [--date AAAA-MM-JJ] [--sortie <dossier>]";
// .mts first: Node loads it as a module in every project, .ts only where package.json says "type": "module".
const DEFAULT_CONFIGS = ["rgesn-audit.config.mts", "rgesn-audit.config.ts"];
const COMMANDS = new Map<string, { usage: string; run(args: string[]): void | Promise<void> }>([
  ["auditer", { usage: "auditer [--config <fichier> | --url <adresse>] [--sortie <dossier>]", run: auditer }],
  ["rejouer", { usage: REJOUER, run: rejouer }],
]);
const USAGES = [...COMMANDS.values()].map(({ usage }) => `rgesn-audit ${usage}`);
const USAGE = USAGES.join(" | ");

// The paths come after the criteria, the two files last.
function print({ evaluation, fichiers, avertissements }: ReplayResult, ...paths: string[]): void {
  for (const warning of avertissements) console.error(warning); // the output holds only the results, for a script to read
  for (const criterion of evaluation.criteres.filter(({ exigences }) => exigences.length > 0)) console.log(`${criterion.id}  ${stateLabel(criterion)}`);
  for (const path of [...paths, fichiers.evaluation, fichiers.rapport]) console.log(path);
}

function rejouer(args: string[]): void {
  const { values } = parseArgs({ args, options: { jeu: { type: "string" }, date: { type: "string" }, sortie: { type: "string", default: ".rgesn-audit" } }, allowPositionals: false });
  if (values.jeu === undefined) throw new Error(`--jeu is required: ${REJOUER}`);
  // Refused here, where it enters, so that the line names the option and not the field of the evaluation.
  if (values.date !== undefined && !isRealDate(values.date)) throw new Error(`--date: ${REAL_DATE_HINT}, got ${JSON.stringify(values.date)}`);
  print(replay({ jeu: values.jeu, sortie: values.sortie, date: values.date }));
}

/** The configuration file of the current directory, when no option names one. */
function defaultConfig(): string {
  const [found, ...others] = DEFAULT_CONFIGS.filter((name) => existsSync(name));
  // Whoever runs the command for the first time learns the file to write, and the way that needs none.
  if (found === undefined) throw new Error(`no ${DEFAULT_CONFIGS[0]} in the current directory: write one, or audit a single page without a file with --url <adresse>`);
  if (others.length > 0) throw new Error(`${[found, ...others].join(" and ")} are both in the current directory: keep one, or name the one to read with --config`);
  return found;
}

async function auditer(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { config: { type: "string" }, url: { type: "string" }, sortie: { type: "string", default: ".rgesn-audit" } }, allowPositionals: false });
  const { config, url, sortie } = values;
  if (config !== undefined && url !== undefined) throw new Error("--url and --config cannot be given together: --url audits one page without a configuration file");
  // Refused here, where it enters, so that the line names the option and not the field of a configuration file.
  if (url !== undefined && !isHttpUrl(url)) throw new Error("--url: expected an absolute http or https address, for instance https://votre-site.example");
  const result = await audit(url === undefined ? { config: config ?? defaultConfig(), sortie } : { url, sortie });
  print(result, result.jeu);
  // Written and printed all the same: the set and the report say which steps failed.
  if (!result.tookPlace) throw new Error("no critical step could be measured: the audit did not take place");
}

export async function main(argv: string[]): Promise<number> {
  try {
    const [name, ...args] = argv;
    if (name === "--help" || name === "-h") {
      for (const usage of USAGES) console.log(usage);
      return 0;
    }
    if (name === "--version") {
      console.log(toolVersion());
      return 0;
    }
    const command = name === undefined ? undefined : COMMANDS.get(name);
    if (command === undefined) throw new Error(name === undefined ? `no command: ${USAGE}` : `unknown command ${JSON.stringify(name)}: ${USAGE}`);
    await command.run(args);
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // An argument parseArgs refuses (an unknown option, say) is answered with the usage of both commands.
    const usage = error instanceof Error && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS_") ? ` — usage: ${USAGE}` : "";
    // One line whatever the message: loadMapping lists its errors on several, and so does an audit on faulty declarations; ";" keeps them apart.
    console.error(`${message.trim().replace(/\s*\n\s*/g, " ; ")}${usage}`);
    return 1;
  }
}
