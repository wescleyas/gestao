/**
 * Publica o build em docs/ (fonte do GitHub Pages).
 * Uso: npm run site
 */
import { cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = process.cwd();
const dist = join(root, "dist");
const docs = join(root, "docs");

await rm(docs, { recursive: true, force: true });
await mkdir(docs, { recursive: true });

for (const entry of await readdir(dist, { withFileTypes: true })) {
  await cp(join(dist, entry.name), join(docs, entry.name), { recursive: true });
}

await writeFile(join(docs, ".nojekyll"), "");
console.log(`docs/ atualizado (${(await readdir(docs)).length} entradas).`);
