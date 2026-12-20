'use strict';

const fs = require('node:fs');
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
process.stdout.write(`Checked ${total} photo records: ${missing} missing, ${oversized} over 400 KB.\n`);
