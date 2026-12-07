// `rgesn-audit auditer` and `rgesn-audit rejouer`: the command line of the audit and of the replay.
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { audit } from "./audit.ts";
import { isRealDate, REAL_DATE_HINT } from "./evidence/records.ts";
import { stateLabel } from "./report/markdown.ts";
import { type ReplayResult, replay } from "./replay.ts";

const REJOUER = "rejouer --jeu <dossier> [--date AAAA-MM-JJ] [--sortie <dossier>]";
const DEFAULT_CONFIG = "rgesn-audit.config.ts";
const COMMANDS = new Map<string, { usage: string; run(args: string[]): void | Promise<void> }>([
  ["auditer", { usage: "auditer [--config <fichier> | --url <adresse>] [--sortie <dossier>]", run: auditer }],
  ["rejouer", { usage: REJOUER, run: rejouer }],
]);
const USAGE = [...COMMANDS.values()].map(({ usage }) => `rgesn-audit ${usage}`).join(" | ");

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

async function auditer(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { config: { type: "string" }, url: { type: "string" }, sortie: { type: "string", default: ".rgesn-audit" } }, allowPositionals: false });
  const { config, url, sortie } = values;
  if (config !== undefined && url !== undefined) throw new Error("--url and --config cannot be given together: --url audits one page without a configuration file");
  // Only when the user named neither: whoever runs the command for the first time learns the way that needs no file.
  if (config === undefined && url === undefined && !existsSync(DEFAULT_CONFIG)) throw new Error(`no ${DEFAULT_CONFIG} in the current directory: --url <adresse> audits a single page without a file`);
  const result = await audit(url === undefined ? { config: config ?? DEFAULT_CONFIG, sortie } : { url, sortie });
  print(result, result.jeu);
  // Written and printed all the same: the set and the report say which steps failed.
  if (!result.tookPlace) throw new Error("no critical step could be measured: the audit did not take place");
}

export async function main(argv: string[]): Promise<number> {
  try {
    const [name, ...args] = argv;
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
