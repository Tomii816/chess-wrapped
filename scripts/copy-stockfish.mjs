import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "node_modules", "stockfish", "bin");
const destDir = path.join(rootDir, "public", "engine");

const FILES_TO_COPY = [
  "stockfish-19-lite-single.js",
  "stockfish-19-lite-single.wasm",
];

fs.mkdirSync(destDir, { recursive: true });

for (const fileName of FILES_TO_COPY) {
  const srcPath = path.join(srcDir, fileName);
  const destPath = path.join(destDir, fileName);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing Stockfish binary file: ${srcPath}`);
  }
  fs.copyFileSync(srcPath, destPath);
}

console.log(`Copied Stockfish lite-single engine assets to ${destDir}`);
