/**
 * Publica o build em docs/ (fonte do GitHub Pages).
 * Uso: npm run site
 *
 * Os arquivos de assets com hash são mantidos de deploys anteriores: quem estiver
 * com o index.html em cache continua carregando até o cache expirar, sem 404.
 */
import { cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = process.cwd();
const dist = join(root, "dist");
const docs = join(root, "docs");

await mkdir(docs, { recursive: true });

for (const entry of await readdir(dist, { withFileTypes: true })) {
  if (entry.name === "assets") continue;
  await cp(join(dist, entry.name), join(docs, entry.name), { recursive: true, force: true });
}

// assets: mescla em vez de substituir
await mkdir(join(docs, "assets"), { recursive: true });
await cp(join(dist, "assets"), join(docs, "assets"), { recursive: true, force: true });

// Limpeza antiga: nada a remover, mas mantém o build anterior acessível.
await rm(join(docs, ".nojekyll"), { force: true });
await writeFile(join(docs, ".nojekyll"), "");

const assets = await readdir(join(docs, "assets"));
console.log(`docs/ atualizado · ${assets.length} arquivos em assets/.`);
