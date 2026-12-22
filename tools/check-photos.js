'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const metadataFile = path.resolve(__dirname, '..', 'data', 'photos.json');
const publicRoot = path.resolve(__dirname, '..', 'public');
const metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
let missing = 0;
let oversized = 0;
let total = 0;

for (const [photographerId, photos] of Object.entries(metadata.photographers)) {
  for (const photo of photos) {
    total += 1;
    const filename = path.resolve(publicRoot, 'photos', photographerId, photo.file);
    if (!filename.startsWith(`${path.resolve(publicRoot, 'photos')}${path.sep}`)) {
      process.stdout.write(`INVALID PATH ${photographerId}/${photo.file}\n`);
      continue;
    }
    if (!fs.existsSync(filename)) {
      missing += 1;
      process.stdout.write(`MISSING ${path.relative(publicRoot, filename)}\n`);
      continue;
    }
    const size = fs.statSync(filename).size;
    if (size > 400 * 1024) {
      oversized += 1;
      process.stdout.write(`OVER 400 KB ${path.relative(publicRoot, filename)} (${size} bytes)\n`);
    }
  }
}
const seen = new Map();
let duplicates = 0;
for (const folder of ['photos', 'occasions', 'hero']) {
  const root = path.join(publicRoot, folder);
  if (!fs.existsSync(root)) continue;
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
  for (const filename of walk(root).filter((name) => /\.jpe?g$/i.test(name))) {
    const hash = crypto.createHash('md5').update(fs.readFileSync(filename)).digest('hex');
    if (seen.has(hash)) { duplicates += 1; process.stdout.write(`DUPLICATE ${path.relative(publicRoot, filename)} = ${seen.get(hash)}\n`); }
    else seen.set(hash, path.relative(publicRoot, filename));
  }
}
// Card covers (first photo of each photographer) must all be different,
// and every portfolio must hold 8 different photos.
const hashOf = (file) => crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex');
const coverHashes = new Map();
let coverDuplicates = 0;
let portfolioDuplicates = 0;
for (const [photographerId, photos] of Object.entries(metadata.photographers)) {
  const hashes = photos.map((photo) => hashOf(path.resolve(publicRoot, 'photos', photographerId, photo.file)));
  if (new Set(hashes).size !== hashes.length) { portfolioDuplicates += 1; process.stdout.write(`PORTFOLIO DUPLICATE inside ${photographerId}\n`); }
  if (coverHashes.has(hashes[0])) { coverDuplicates += 1; process.stdout.write(`CARD DUPLICATE ${photographerId} = ${coverHashes.get(hashes[0])}\n`); }
  else coverHashes.set(hashes[0], photographerId);
}
process.stdout.write(`Checked ${total} photo records: ${missing} missing, ${oversized} over 400 KB, ${duplicates} duplicate images (${seen.size} unique).\n`);
process.stdout.write(`Photographer cards: ${coverHashes.size} different cover photos, ${coverDuplicates} card duplicates. Portfolios with internal duplicates: ${portfolioDuplicates}.\n`);
process.stdout.write('Perceptual near-duplicate scan: python3 tools/check-photos-perceptual.py\n');
if (missing || oversized || duplicates || coverDuplicates || portfolioDuplicates) process.exitCode = 1;
