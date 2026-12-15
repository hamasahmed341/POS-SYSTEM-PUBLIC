#!/usr/bin/env bash
set -euo pipefail

BIN_DIR="src-tauri/binaries"
NATIVE_DIR="dist/native"
mkdir -p "$BIN_DIR" "$NATIVE_DIR"

OS="$(uname -s)"
ARCH="$(uname -m)"
PKG_NODE="node20"
NODE_TARGET_VER="20.18.0"

case "$OS-$ARCH" in
  Darwin-arm64)
    TARGET_TRIPLE="aarch64-apple-darwin"
    PKG_TARGET="${PKG_NODE}-macos-arm64"
    EXT=""
    ;;
  Darwin-x86_64)
    TARGET_TRIPLE="x86_64-apple-darwin"
    PKG_TARGET="${PKG_NODE}-macos-x64"
    EXT=""
    ;;
  MINGW*|MSYS*|CYGWIN*|Windows_NT*)
    TARGET_TRIPLE="x86_64-pc-windows-msvc"
    PKG_TARGET="${PKG_NODE}-win-x64"
    EXT=".exe"
    ;;
  *)
    echo "Unsupported OS/Arch: $OS-$ARCH"
    exit 1
    ;;
esac

TSC="./node_modules/.bin/tsc"
ESBUILD="./node_modules/.bin/esbuild"
PKG="./node_modules/.bin/pkg"
PREBUILD="./node_modules/.bin/prebuild-install"

if [ ! -x "$TSC" ] || [ ! -x "$ESBUILD" ] || [ ! -x "$PKG" ]; then
  echo "Missing local devDependencies. Run 'npm install' first."
  exit 1
fi

echo "[1/4] Preparing native better_sqlite3.node for $PKG_NODE ($NODE_TARGET_VER)..."
if [ ! -f "${NATIVE_DIR}/better_sqlite3.node" ]; then
  TMP_BS3="$(mktemp -d)"
  cp node_modules/better-sqlite3/package.json "$TMP_BS3/package.json"
  (cd "$TMP_BS3" && "$(cd - >/dev/null && pwd)/$PREBUILD" -r node -t "$NODE_TARGET_VER")
  cp "$TMP_BS3/build/Release/better_sqlite3.node" "${NATIVE_DIR}/better_sqlite3.node"
  rm -rf "$TMP_BS3"
fi

echo "[2/4] Typechecking TypeScript..."
"$TSC" --noEmit

echo "[3/4] Bundling Node.js sidecar with esbuild..."
"$ESBUILD" src/main.ts \
  --bundle \
  --platform=node \
  --target="$PKG_NODE" \
  --format=cjs \
  --external:better-sqlite3 \
  --outfile=dist/sidecar.cjs

echo "[4/4] Packaging sidecar binary for $TARGET_TRIPLE ($PKG_TARGET)..."
"$PKG" dist/sidecar.cjs \
  --config package.json \
  --targets "$PKG_TARGET" \
  --output "${BIN_DIR}/pos-agent-sidecar-${TARGET_TRIPLE}${EXT}"

echo "Sidecar built: ${BIN_DIR}/pos-agent-sidecar-${TARGET_TRIPLE}${EXT}"
