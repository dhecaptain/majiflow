import { existsSync, readFileSync } from "node:fs";

/**
 * Values Next.js bakes into the site at build time (`NEXT_PUBLIC_*`). A
 * deploy can take them from the shell or from the gitignored
 * `.env.production`, which `next build` reads on its own. Worker secrets
 * (`wrangler secret`) arrive too late for these.
 */
export const BUILD_ENV_FILE = ".env.production";

/** Parse `KEY=value` lines (optionally `export`ed and quoted); comments are skipped. */
export function parseEnv(text) {
  const values = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    const quoted = value.match(/^(["'])(.*)\1$/);
    if (quoted) value = quoted[2];
    else value = value.replace(/\s+#.*$/, "");
    values.set(match[1], value);
  }
  return values;
}

/**
 * The value the build will see for `name`: the shell wins (as it does for
 * `next build`), then `.env.production`. Returns "" when neither sets it.
 */
export function buildValue(name, { env = process.env, file = BUILD_ENV_FILE } = {}) {
  const fromShell = env[name]?.trim();
  if (fromShell) return fromShell;
  if (!existsSync(file)) return "";
  return parseEnv(readFileSync(file, "utf8")).get(name)?.trim() ?? "";
}
