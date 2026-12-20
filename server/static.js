'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const config = require('./config');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2'
};

function resolvePublicPath(rawPath) {
  let decoded;
  try { decoded = decodeURIComponent(rawPath); } catch { return null; }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.split('/').filter(Boolean);
  if (segments.some((segment) => segment.startsWith('.') || segment === '..')) return null;
  const relative = segments.length ? path.join(...segments) : 'index.html';
  const resolved = path.resolve(config.publicDir, relative);
  return resolved.startsWith(`${path.resolve(config.publicDir)}${path.sep}`) ? resolved : null;
}

const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.svg']);

async function serve(request, response, pathname) {
  const filename = resolvePublicPath(pathname);
  if (!filename) return false;
  let content;
  try {
    const info = await fs.stat(filename);
    if (!info.isFile()) return false;
    content = await fs.readFile(filename);
  } catch { return false; }

  const ext = path.extname(filename).toLowerCase();
  const baseHash = crypto.createHash('sha1').update(content).digest('hex');
  const shouldGzip = COMPRESSIBLE.has(ext) && content.length > 512 && /\bgzip\b/.test(request.headers['accept-encoding'] || '');
  const etag = shouldGzip ? `"${baseHash}-gz"` : `"${baseHash}"`;
  response.setHeader('ETag', etag);
  response.setHeader('Cache-Control', ['.html', '.js', '.css'].includes(ext) ? 'no-cache' : 'public, max-age=3600');
  response.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  if (COMPRESSIBLE.has(ext)) response.setHeader('Vary', 'Accept-Encoding');
  if (request.headers['if-none-match'] === etag) {
    response.statusCode = 304;
    response.end();
    return true;
  }
  if (request.method === 'HEAD') {
    response.setHeader('Content-Length', content.length);
    response.end();
    return true;
  }
  if (shouldGzip) {
    const compressed = zlib.gzipSync(content, { level: 6 });
    response.setHeader('Content-Encoding', 'gzip');
    response.setHeader('Content-Length', compressed.length);
    response.end(compressed);
  } else {
    response.setHeader('Content-Length', content.length);
    response.end(content);
  }
  return true;
}

module.exports = { serve, resolvePublicPath };
