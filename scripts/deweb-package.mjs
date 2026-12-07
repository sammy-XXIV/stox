#!/usr/bin/env node
/**
 * Packages app/ into a single self-contained dist/index.html for X Layer DeWEB
 * (TapeOut SiteRegistry: 0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6).
 *
 * Splits the bundle into <=24,000-byte chunks and writes dist/deweb-manifest.json
 * with the exact SHA-256 hash checked by TapeKit.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const appDir = path.join(root, 'app');
const distDir = path.join(root, 'dist');
const CHUNK_MAX = 24_000;

const html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(appDir, 'styles.css'), 'utf8');
const dataJs = fs.readFileSync(path.join(appDir, 'data.js'), 'utf8');
const appJs = fs.readFileSync(path.join(appDir, 'app.js'), 'utf8');

const bundled = html
  .replace('<link rel="stylesheet" href="./styles.css" />', `<style>\n${css}\n</style>`)
  .replace('<script src="./data.js"></script>', `<script>\n${dataJs}\n</script>`)
  .replace('<script src="./app.js"></script>', `<script>\n${appJs}\n</script>`);

fs.mkdirSync(distDir, { recursive: true });
const outHtml = path.join(distDir, 'index.html');
fs.writeFileSync(outHtml, bundled, 'utf8');

const buf = Buffer.from(bundled, 'utf8');
const sha256 = '0x' + crypto.createHash('sha256').update(buf).digest('hex');

const chunks = [];
for (let off = 0; off < buf.length; off += CHUNK_MAX) {
  const slice = buf.subarray(off, Math.min(buf.length, off + CHUNK_MAX));
  chunks.push({
    index: chunks.length,
    byteLength: slice.length,
    sha256: '0x' + crypto.createHash('sha256').update(slice).digest('hex'),
  });
}

const manifest = {
  file: '/index.html',
  contentType: 'text/html; charset=utf-8',
  totalBytes: buf.length,
  sha256,
  chunkMaxBytes: CHUNK_MAX,
  chunkCount: chunks.length,
  siteRegistry: '0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6',
  dewebOpener: '0x536adD8F30f03b69f6fbF29d425A816A0dC50106',
  domainBinding: '0x68809Fd2fb343aA57D0aeB7f33Defe477c9666f9',
  chunks,
};

fs.writeFileSync(path.join(distDir, 'deweb-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

console.log(`Packaged ${outHtml}`);
console.log(`  Total size : ${buf.length.toLocaleString()} bytes (${(buf.length / 1024).toFixed(1)} KB)`);
console.log(`  SHA-256    : ${sha256}`);
console.log(`  DeWEB chunks (<=24,000 B): ${chunks.length}`);
