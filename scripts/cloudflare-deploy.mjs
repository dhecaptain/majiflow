#!/usr/bin/env node
/**
 * Build and deploy the Cloudflare Worker without local development values.
 *
 * `opennextjs-cloudflare build` bundles the project's .env files into the
 * Worker as fallbacks for missing secrets, and `.env.local` holds development
 * values (the dev database URL, dev admin key, MF_PAYMENTS_MODE=dev). This
 * script moves `.env.local` aside for the build, checks none of its keys were
 * bundled, deploys, and always puts the file back.
 *
 * Usage: NEXT_PUBLIC_SITE_URL=https://example.com NEXT_PUBLIC_ARCGIS_API_KEY=... pnpm cf:deploy [wrangler args]
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, renameSync } from "node:fs";

const LOCAL = ".env.local";
const BACKUP = ".env.local.cf-deploy-backup";
const BUNDLED_ENV = ".open-next/cloudflare/next-env.mjs";

let moved = false;
function restore() {
  if (moved && existsSync(BACKUP)) {
    renameSync(BACKUP, LOCAL);
    moved = false;
  }
}

// process.exit skips `finally`, so every exit path restores .env.local itself.
function fail(message) {
  restore();
  console.error(`\n[cf:deploy] ${message}`);
  process.exit(1);
}

function run(args) {
  const result = spawnSync("pnpm", ["exec", ...args], { stdio: "inherit" });
  return result.status ?? 1;
}

function envKeys(text) {
  return new Set([...text.matchAll(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/gm)].map((m) => m[1]));
}

// A previous run that was killed mid-build leaves the backup behind.
if (existsSync(BACKUP)) {
  if (existsSync(LOCAL)) fail(`Both ${LOCAL} and ${BACKUP} exist. Keep the right one and delete the other.`);
  renameSync(BACKUP, LOCAL);
  console.log(`[cf:deploy] Restored ${LOCAL} from an interrupted run.`);
}

const site = process.env.NEXT_PUBLIC_SITE_URL?.trim() ?? "";
if (!/^https:\/\//.test(site) || /localhost|127\.0\.0\.1/.test(site)) {
  fail("Set NEXT_PUBLIC_SITE_URL to the live https:// address; it is baked in at build time.");
}

if (!process.env.NEXT_PUBLIC_ARCGIS_API_KEY?.trim()) {
  console.warn("[cf:deploy] NEXT_PUBLIC_ARCGIS_API_KEY is not set; the map will ship without its Satellite view.");
}

const localKeys = existsSync(LOCAL) ? envKeys(readFileSync(LOCAL, "utf8")) : new Set();
let status = 1;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    restore();
    process.exit(130);
  });
}

try {
  if (existsSync(LOCAL)) {
    renameSync(LOCAL, BACKUP);
    moved = true;
  }

  status = run(["opennextjs-cloudflare", "build"]);
  if (status !== 0) fail("Build failed; nothing was deployed.");

  const bundled = existsSync(BUNDLED_ENV) ? readFileSync(BUNDLED_ENV, "utf8") : "";
  const leaked = [...localKeys].filter((key) => bundled.includes(`"${key}"`));
  if (leaked.length > 0) fail(`Development values were bundled (${leaked.join(", ")}); nothing was deployed.`);

  status = run(["opennextjs-cloudflare", "deploy", ...process.argv.slice(2)]);
} finally {
  restore();
}
process.exit(status);
