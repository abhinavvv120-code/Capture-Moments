'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const root = path.resolve(__dirname, '..', 'public');
function listFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(absolute) : [absolute];
  });
}

for (const kind of ['css', 'js']) {
  const files = listFiles(path.join(root, kind));
  const raw = files.reduce((sum, file) => sum + fs.statSync(file).size, 0);
  const gzip = files.reduce((sum, file) => sum + zlib.gzipSync(fs.readFileSync(file), { level: 9 }).length, 0);
  process.stdout.write(`${kind.toUpperCase()}: ${files.length} files · ${raw} raw bytes (${(raw / 1024).toFixed(2)} KB) · ${gzip} gzip bytes (${(gzip / 1024).toFixed(2)} KB)\n`);
  for (const file of files) process.stdout.write(`  ${path.relative(root, file)}: ${fs.statSync(file).size} bytes\n`);
}
