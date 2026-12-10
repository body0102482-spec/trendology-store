// Builds the standalone Trendology client for the Hostinger VPS / Dokploy
// deployment (see deploy/README.md). It bundles the exact same React app as
// the Muse artifact, swapping only the two Muse-SDK touch points:
//   - src/api.ts   -> deploy/standalone/api.ts   (plain fetch to /actions)
//   - src/main.tsx -> deploy/standalone/main.tsx (plain React Query client)
// and neutralising the SDK's actionFields macro + safe-area Tailwind plugin,
// neither of which exists outside Muse. Output: deploy/dist/.
//
// Runs in Docker (client source copied to ./client-src) and locally for
// testing (falls back to ../client/src).
import { cp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";

const deployDir = import.meta.dir;
const rootDir = join(deployDir, "..");
const workDir = join(deployDir, ".build-client");
const outDir = join(deployDir, "dist");

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

const clientSrc = (await exists(join(rootDir, "client-src")))
  ? join(rootDir, "client-src")
  : join(rootDir, "client", "src");

await rm(workDir, { force: true, recursive: true });
await rm(outDir, { force: true, recursive: true });
await cp(clientSrc, join(workDir, "src"), { recursive: true });

// Swap the Muse-SDK touch points for the standalone shims.
await cp(join(deployDir, "standalone", "api.ts"), join(workDir, "src", "api.ts"));
await cp(join(deployDir, "standalone", "main.tsx"), join(workDir, "src", "main.tsx"));
await cp(join(deployDir, "standalone", "index.html"), join(workDir, "index.html"));

// App.tsx: drop the actionFields macro (it reads server actions from disk
// at build time inside Muse). Input limits still enforced server-side by
// deploy/server.ts; FIELDS becomes a deep proxy that yields no attributes.
const appPath = join(workDir, "src", "App.tsx");
let app = await readFile(appPath, "utf8");
app = app
  .replace(
    'import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };\n',
    "",
  )
  .replace('import type { Actions } from "../../server/src/actions";\n', "")
  .replace(
    "const FIELDS = actionFields<typeof Actions>();",
    [
      "// Standalone build: no SDK field macro — server validates all limits.",
      "const FIELDS: any = new Proxy(",
      "  {},",
      "  { get: (_t, _k) => new Proxy({}, { get: () => ({}) }) },",
      ");",
    ].join("\n"),
  );
if (app.includes("@hatch/space-sdk")) {
  throw new Error("App.tsx still references @hatch/space-sdk after patching");
}
await writeFile(appPath, app);

// theme.css: tailwindcss-safe-area is a Muse-side plugin; provide the two
// utilities the app uses (pt-safe / pb-safe) directly.
const themePath = join(workDir, "src", "theme.css");
let theme = await readFile(themePath, "utf8");
theme = theme.replace('@import "tailwindcss-safe-area";\n', "");
theme += [
  "",
  "/* Standalone safe-area utilities (replacing tailwindcss-safe-area). */",
  ".pt-safe { padding-top: env(safe-area-inset-top, 0px); }",
  ".pb-safe { padding-bottom: env(safe-area-inset-bottom, 0px); }",
  "",
].join("\n");
await writeFile(themePath, theme);

const result = await Bun.build({
  entrypoints: [join(workDir, "index.html")],
  outdir: outDir,
  minify: true,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  naming: {
    asset: "assets/[name]-[hash].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    entry: "[name].[ext]",
  },
  plugins: [tailwindPlugin],
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("standalone client build failed");
}

// Bun emits imported-asset URLs as bare "./<name>-<hash>.<ext>" while the
// files land in assets/; re-prefix them (same fix the Muse SDK applies).
const assetFiles = result.outputs
  .filter((output) => output.kind === "asset")
  .map((output) => basename(output.path));
for (const output of result.outputs) {
  if (!/\.(js|css|html)$/.test(output.path)) continue;
  let text = await output.text();
  let changed = false;
  for (const name of assetFiles) {
    const bare = `./${name}`;
    if (text.includes(bare)) {
      text = text.split(bare).join(`./assets/${name}`);
      changed = true;
    }
  }
  if (changed) await writeFile(output.path, text);
}

console.log(
  `standalone client built -> ${outDir} (${result.outputs.length} files)`,
);
