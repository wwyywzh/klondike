import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '../public');
const outPath =
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/1299d29f-9560-4e15-b013-5f32da1a1bb5/scratch/cf-assets.json';

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const manifest = {};
const files = {};
let totalBytes = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
    } else if (entry.isFile()) {
      const rel = path.relative(publicDir, full).split(path.sep).join('/');
      const manifestPath = `/${rel}`;
      const buf = fs.readFileSync(full);
      const ext = path.extname(rel).toLowerCase();
      const extNoDot = ext.startsWith('.') ? ext.slice(1) : ext;
      const base64 = buf.toString('base64');
      // Cloudflare Workers Assets API hash format: sha256(base64(bytes) + extWithoutDot).slice(0, 32)
      const hash = crypto
        .createHash('sha256')
        .update(base64 + extNoDot)
        .digest('hex')
        .slice(0, 32);

      manifest[manifestPath] = { hash, size: buf.length };
      files[hash] = {
        path: manifestPath,
        mime: MIME_MAP[ext] || 'application/octet-stream',
        size: buf.length,
        base64,
      };
      totalBytes += buf.length;
    }
  }
}

walk(publicDir);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ manifest, files }), 'utf8');

console.log(`Prepared ${Object.keys(manifest).length} assets (${totalBytes} raw bytes):`);
for (const [p, meta] of Object.entries(manifest)) {
  console.log(`  ${p} -> ${meta.hash} (${meta.size} B, ${files[meta.hash].mime})`);
}
console.log(`Bundle written to ${outPath}`);
