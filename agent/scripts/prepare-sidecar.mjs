import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function resolveTargetTriple() {
  if (process.env.POS_AGENT_TARGET_TRIPLE) {
    return process.env.POS_AGENT_TARGET_TRIPLE;
  }

  const rustcOut = execSync("rustc -vV", { encoding: "utf8" });
  const hostMatch = rustcOut.match(/^host:\s*(.+)$/m);
  if (hostMatch && hostMatch[1]) {
    return hostMatch[1].trim();
  }

  if (process.platform === "darwin") {
    return process.arch === "arm64"
      ? "aarch64-apple-darwin"
      : "x86_64-apple-darwin";
  }
  if (process.platform === "win32") {
    return "x86_64-pc-windows-msvc";
  }
  return "x86_64-unknown-linux-gnu";
}

const rootDir = process.cwd();
const distDir = path.join(rootDir, "dist");
const builtEntry = path.join(distDir, "main.js");
if (!fs.existsSync(builtEntry)) {
  console.error("Missing dist/main.js. Run `npm run build:node` first.");
  process.exit(1);
}

const triple = resolveTargetTriple();
const ext = process.platform === "win32" ? ".exe" : "";
const binDir = path.join(rootDir, "src-tauri", "binaries");
fs.mkdirSync(binDir, { recursive: true });

// Sync compiled module subdirectories so relative ESM imports from the sidecar resolve
for (const entry of fs.readdirSync(distDir, { withFileTypes: true })) {
  const srcPath = path.join(distDir, entry.name);
  const destPath = path.join(binDir, entry.name);
  if (entry.isDirectory()) {
    fs.cpSync(srcPath, destPath, { recursive: true, force: true });
  } else if (entry.name.endsWith(".js") && entry.name !== "main.js") {
    fs.copyFileSync(srcPath, destPath);
  }
}

const targetPath = path.join(binDir, `pos-agent-worker-${triple}${ext}`);
fs.copyFileSync(builtEntry, targetPath);
if (process.platform !== "win32") {
  fs.chmodSync(targetPath, 0o755);
}

console.log(`Prepared Tauri sidecar binary: ${targetPath}`);
