'use strict';

const http = require('node:http');
const os = require('node:os');
const { URL } = require('node:url');
const config = require('./config');
const db = require('./db');
const router = require('./router');
const security = require('./security');
const staticFiles = require('./static');
const bookings = require('./bookings');

function detectLanIPv4() {
  const addresses = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) addresses.push(entry.address);
    }
  }
  return [...new Set(addresses)];
}

async function handle(request, response) {
  security.securityHeaders(response);
  try {
    const host = request.headers.host || `${config.host}:${config.port}`;
    const url = new URL(request.url, `http://${host}`);
    if (!['GET', 'HEAD', 'POST', 'DELETE'].includes(request.method)) {
      response.setHeader('Allow', 'GET, HEAD, POST, DELETE');
      response.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' } }));
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      await router.dispatch(request, response, url);
      return;
    }
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (await staticFiles.serve(request, response, url.pathname)) return;
    }
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end('Not found');
  } catch (error) {
    if (response.headersSent) { response.destroy(); return; }
    const result = security.errorResponse(error);
    response.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(result.body));
    if (result.status === 500) process.stderr.write(`Request failed: ${error.stack || error.message}\n`);
  }
}

async function start() {
  const seedModule = require('../data/seed');
  await db.initialize(seedModule.createSeed);
  await bookings.sweepMissedAdvances();
  const server = http.createServer(handle);
  server.requestTimeout = 30_000;
  server.headersTimeout = 35_000;
  server.listen(config.port, config.host, () => {
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : config.port;
    const lines = [
      `CaptureMoments ${config.version} listening at http://${config.host}:${port}`,
      `  Local:   http://localhost:${port}`
    ];
    const lanIps = detectLanIPv4();
    if (lanIps.length) {
      for (const ip of lanIps) lines.push(`  Wi-Fi:   http://${ip}:${port}`);
    } else {
      lines.push(`  Wi-Fi:   http://<laptop-IP>:${port}`);
    }
    lines.push('  Tip (Windows): run "ipconfig" and use IPv4 Address on the same Wi-Fi.');
    lines.push('  Tip (Mac/Linux): run "ipconfig getifaddr en0" (Mac) or "hostname -I" (Linux).');
    process.stdout.write(`${lines.join('\n')}\n`);
  });
  const sweep = setInterval(() => bookings.sweepMissedAdvances().catch((error) => process.stderr.write(`Advance sweep failed: ${error.message}\n`)), 5 * 60_000);
  sweep.unref();
  const stop = () => server.close(() => process.exit(0));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  return server;
}

if (require.main === module) start().catch((error) => {
  process.stderr.write(`Startup failed: ${error.message}\n`);
  process.exitCode = 1;
});

module.exports = { handle, start };
