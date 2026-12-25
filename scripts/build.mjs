import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import { extname, join, relative, resolve } from "node:path";

const source = resolve("src");
const output = resolve("dist");
const allowedExtensions = new Set([".html", ".js", ".css"]);
const forbiddenName = /(^|[._-])(credential|secret|token|photo|private-data)([._-]|$)/i;

async function copyTree(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const sourcePath = join(directory, entry.name);
    if (entry.isSymbolicLink() || forbiddenName.test(entry.name)) {
      throw new Error(`Refusing unsafe web asset: ${relative(source, sourcePath)}`);
    }
    if (entry.isDirectory()) {
      await copyTree(sourcePath);
      continue;
    }
    if (!entry.isFile() || !allowedExtensions.has(extname(entry.name).toLowerCase())) {
      throw new Error(`Refusing non-code public asset: ${relative(source, sourcePath)}`);
    }
    const destination = join(output, relative(source, sourcePath));
    await mkdir(resolve(destination, ".."), { recursive: true });
    await copyFile(sourcePath, destination);
  }
}

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await copyTree(source);
console.log("Built the local UI from HTML, CSS, and JavaScript only (no media assets).");
