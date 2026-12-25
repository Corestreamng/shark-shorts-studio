/**
 * Argument parsing for the studio CLI.
 *
 * Flags listed in VALUE_FLAGS consume the next argv token as their value.
 * Any other `--flag` is a boolean toggle. `--set` and `--char` are repeatable
 * (every occurrence is collected). Anything that is not a `--flag` is a
 * positional argument. Keeping this in one place means a missing value-flag
 * (like a `--length` that silently turns its value into a positional topic
 * fragment) is caught by tests instead of only in the wild.
 */

export const VALUE_FLAGS = new Set([
  "--category", "--tag", "--notes", "--assets", "--docs", "--scene", "--n", "--rounds",
  "--format", "--limit", "--style", "--drama-style", "--set", "--char", "--preset",
  "--tone", "--length", "--seconds", "--speed", "--pause", "--tail", "--wps", "--text",
  "--side", "--frequency", "--prop", "--variant", "--pack", "--key", "--lang", "--q",
  "--role", "--voice", "--piper", "--line", "--mode", "--engine", "--llm",
]);

export interface ParsedArgv {
  cmd: string | undefined;
  opts: Record<string, string | true>;
  setFlags: string[];
  charFlags: string[];
  pos: string[];
}

export function parseArgv(argv: string[]): ParsedArgv {
  const cmd = argv[0];
  const opts: Record<string, string | true> = {};
  const setFlags: string[] = [];
  const charFlags: string[] = [];
  const pos: string[] = [];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--set") { setFlags.push(argv[++i] ?? ""); continue; }
    if (a === "--char") { charFlags.push(argv[++i] ?? ""); continue; }
    if (a.startsWith("--")) { if (VALUE_FLAGS.has(a)) opts[a] = argv[++i] ?? ""; else opts[a] = true; }
    else pos.push(a);
  }
  return { cmd, opts, setFlags, charFlags, pos };
}
