import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";

// Workers KV backs Next's data cache (the 60-second `unstable_cache` of public
// stations in src/lib/server/catalog.ts) and prerendered pages. Binding:
// NEXT_INC_CACHE_KV in wrangler.jsonc.
export default defineCloudflareConfig({
  incrementalCache: kvIncrementalCache,
});
