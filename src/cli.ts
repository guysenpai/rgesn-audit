// `constat rejouer`: the command line of the replay.
import { parseArgs } from "node:util";
import { stateLabel } from "./report/markdown.ts";
import { replay } from "./replay.ts";

const USAGE = "rejouer --jeu <dossier> [--date AAAA-MM-JJ] [--sortie <dossier>]";

function rejouer(args: string[]): void {
  const { values } = parseArgs({ args, options: { jeu: { type: "string" }, date: { type: "string" }, sortie: { type: "string", default: ".constat" } }, allowPositionals: false });
  if (values.jeu === undefined) throw new Error(`--jeu is required: ${USAGE}`);
  const { evaluation, fichiers, avertissements } = replay({ jeu: values.jeu, sortie: values.sortie, date: values.date });
  for (const warning of avertissements) console.error(warning); // the output holds only the results, for a script to read
  for (const criterion of evaluation.criteres.filter(({ exigences }) => exigences.length > 0)) console.log(`${criterion.id}  ${stateLabel(criterion)}`);
  console.log(fichiers.evaluation);
  console.log(fichiers.rapport);
}

export async function main(argv: string[]): Promise<number> {
  try {
    const [command, ...args] = argv;
    if (command !== "rejouer") throw new Error(command === undefined ? `no command: ${USAGE}` : `unknown command ${JSON.stringify(command)}: ${USAGE}`);
    rejouer(args);
    return 0;
  } catch (error) {
    // One line whatever the message: loadMapping lists its errors on several.
    console.error((error instanceof Error ? error.message : String(error)).replace(/\s*\n\s*/g, " ").trim());
    return 1;
  }
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
