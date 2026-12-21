import { readFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"))

await build({
  absWorkingDir: root,
  entryPoints: ["src/desktop.ts"],
  outfile: "gui/init.js",
  bundle: true,
  format: "cjs",
  platform: "neutral",
  target: "es2021",
  external: ["@opencode/*", "@rune/*"],
  legalComments: "none",
  banner: {
    js: `/*! ${pkg.name} v${pkg.version} | MIT | https://github.com/AquariusCZ/${pkg.name} */`,
  },
  footer: {
    js: "module.exports = module.exports && module.exports.default ? module.exports.default : module.exports;",
  },
})

console.log(`built gui/init.js (v${pkg.version})`)
