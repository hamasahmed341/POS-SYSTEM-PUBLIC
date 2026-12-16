import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createSolidPng(size, r, g, b, a = 255) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(size, 0);
  ihdrData.writeUInt32BE(size, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 6;
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const stride = 1 + size * 4;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const px = rowStart + 1 + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdrData),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function createPngEmbeddedIco(pngBuf, size) {
  // ICO header (6 bytes) + 1 directory entry (16 bytes) + PNG payload
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = ICO
  header.writeUInt16LE(1, 4); // count: 1 image

  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size; // width (0 = 256)
  entry[1] = size >= 256 ? 0 : size; // height (0 = 256)
  entry[2] = 0; // color palette count
  entry[3] = 0; // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(pngBuf.length, 8); // bytes in resource
  entry.writeUInt32LE(22, 12); // image offset (6 + 16)

  return Buffer.concat([header, entry, pngBuf]);
}

function tryBuildMacIcns(outDir) {
  if (process.platform !== "darwin") {
    return;
  }

  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "pos-agent-iconset-"));
  const iconsetDir = path.join(tmpBase, "icon.iconset");
  fs.mkdirSync(iconsetDir, { recursive: true });

  const sizes = [16, 32, 128, 256, 512];
  for (const sz of sizes) {
    fs.writeFileSync(
      path.join(iconsetDir, `icon_${sz}x${sz}.png`),
      createSolidPng(sz, 30, 58, 138),
    );
    if (sz <= 256) {
      fs.writeFileSync(
        path.join(iconsetDir, `icon_${sz}x${sz}@2x.png`),
        createSolidPng(sz * 2, 30, 58, 138),
      );
    }
  }

  try {
    execFileSync(
      "iconutil",
      ["-c", "icns", iconsetDir, "-o", path.join(outDir, "icon.icns")],
      {
        stdio: "ignore",
      },
    );
  } catch {
    // Fallback if iconutil is unavailable
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
}

const outDir = path.resolve("src-tauri/icons");
fs.mkdirSync(outDir, { recursive: true });

const png32 = createSolidPng(32, 30, 58, 138);
const png128 = createSolidPng(128, 30, 58, 138);
const png256 = createSolidPng(256, 30, 58, 138);
const png512 = createSolidPng(512, 30, 58, 138);

fs.writeFileSync(path.join(outDir, "32x32.png"), png32);
fs.writeFileSync(path.join(outDir, "128x128.png"), png128);
fs.writeFileSync(path.join(outDir, "128x128@2x.png"), png256);
fs.writeFileSync(path.join(outDir, "icon.png"), png512);
fs.writeFileSync(
  path.join(outDir, "icon.ico"),
  createPngEmbeddedIco(png32, 32),
);
tryBuildMacIcns(outDir);

console.log("Generated icons in src-tauri/icons/");
