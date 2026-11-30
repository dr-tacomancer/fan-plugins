/**
 * Bundles `src/main.ts` into `main.js`, following Obsidian's sample-plugin template, and compiles
 * the Svelte components it imports.
 *
 * Usage: `node esbuild.config.mjs production` for a minified release build, or
 * `node esbuild.config.mjs dev` to watch, rebuild and copy the plugin into `test-vault/`.
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";
import esbuildSvelte from "esbuild-svelte";

const packageDir = dirname(fileURLToPath(import.meta.url));
const production = process.argv[2] === "production";
const releaseFiles = ["main.js", "manifest.json", "styles.css"];

// Copies rather than symlinks: macOS file events fire on the symlink's target, not the link, so
// the Hot Reload plugin would never see a rebuild through a symlink.
const vaultPluginDir = resolve(packageDir, "../../test-vault/.obsidian/plugins/fan-research");

/** esbuild plugin that copies the release files into the test vault after each build. */
const copyToTestVault = {
  name: "copy-to-test-vault",
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length > 0) return;
      mkdirSync(vaultPluginDir, { recursive: true });
      for (const file of releaseFiles) {
        copyFileSync(join(packageDir, file), join(vaultPluginDir, file));
      }
      // Tells the Hot Reload plugin to watch this folder and reload the plugin on change.
      writeFileSync(join(vaultPluginDir, ".hotreload"), "");
      console.log(`[dev] copied to ${vaultPluginDir}`);
    });
  },
};

const context = await esbuild.context({
  absWorkingDir: packageDir,
  entryPoints: ["src/main.ts"],
  bundle: true,
  // Provided by Obsidian at runtime; bundling them would break the plugin.
  external: [
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
    ...builtinModules,
  ],
  format: "cjs",
  target: "es2022",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  treeShaking: true,
  minify: production,
  outfile: "main.js",
  // Svelte resolves its client runtime through the "svelte" and "browser" export conditions.
  conditions: ["svelte", "browser"],
  // Components carry no <style> blocks: their classes are styled in styles.css with Obsidian's
  // variables, so the plugin ships one stylesheet.
  plugins: [
    esbuildSvelte({ compilerOptions: { css: "external" } }),
    ...(production ? [] : [copyToTestVault]),
  ],
});

if (production) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
