import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildValue, parseEnv } from "./build-env.mjs";

describe("parseEnv", () => {
  it("reads plain, exported, quoted and commented lines", () => {
    const values = parseEnv(
      [
        "# a comment",
        "NEXT_PUBLIC_SITE_URL=https://example.com",
        "export NEXT_PUBLIC_ARCGIS_API_KEY=\"AAPK abc\"",
        "SINGLE='x y'",
        "TRAILING=value # note",
        "not a line",
      ].join("\n")
    );
    expect(values.get("NEXT_PUBLIC_SITE_URL")).toBe("https://example.com");
    expect(values.get("NEXT_PUBLIC_ARCGIS_API_KEY")).toBe("AAPK abc");
    expect(values.get("SINGLE")).toBe("x y");
    expect(values.get("TRAILING")).toBe("value");
    expect(values.size).toBe(4);
  });
});

describe("buildValue", () => {
  let dir;
  const fileWith = (text) => {
    dir = mkdtempSync(join(tmpdir(), "build-env-"));
    const file = join(dir, ".env.production");
    writeFileSync(file, text);
    return file;
  };
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("prefers the shell over .env.production, like next build", () => {
    const file = fileWith("NEXT_PUBLIC_ARCGIS_API_KEY=from-file\n");
    expect(buildValue("NEXT_PUBLIC_ARCGIS_API_KEY", { env: { NEXT_PUBLIC_ARCGIS_API_KEY: "from-shell" }, file })).toBe(
      "from-shell"
    );
  });

  it("falls back to .env.production", () => {
    const file = fileWith("NEXT_PUBLIC_ARCGIS_API_KEY=from-file\n");
    expect(buildValue("NEXT_PUBLIC_ARCGIS_API_KEY", { env: {}, file })).toBe("from-file");
  });

  it("treats blank values and a missing file as unset", () => {
    const file = fileWith("NEXT_PUBLIC_ARCGIS_API_KEY=\n");
    expect(buildValue("NEXT_PUBLIC_ARCGIS_API_KEY", { env: { NEXT_PUBLIC_ARCGIS_API_KEY: "  " }, file })).toBe("");
    expect(buildValue("NEXT_PUBLIC_ARCGIS_API_KEY", { env: {}, file: join(tmpdir(), "no-such-env-file") })).toBe("");
  });
});
