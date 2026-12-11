'use strict';
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '../dist');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.zip': 'application/zip'
};

function createServer() {
  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache');
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }
    let name;
    try { name = decodeURIComponent((req.url || '/').split('?')[0]); }
    catch { res.writeHead(400); return res.end('Bad request'); }
    if (name.includes('\0') || name.includes('\\') ||
        name.split('/').some(part => part.startsWith('.'))) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    if (name === '/') name = '/index.html';
    const candidate = path.resolve(ROOT, '.' + name);
    if (!candidate.startsWith(ROOT + path.sep)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    try {
      const real = await fs.realpath(candidate);
      if (!real.startsWith(ROOT + path.sep)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      const stat = await fs.stat(real);
      if (!stat.isFile()) { res.writeHead(404); return res.end('Not found'); }
      const body = await fs.readFile(real);
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(real).toLowerCase()] || 'application/octet-stream',
        'Content-Length': body.length
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      const expected = error.code === 'ENOENT' || error.code === 'ENOTDIR';
      res.writeHead(expected ? 404 : 500);
      res.end(expected ? 'Not found' : 'Unable to read file');
    }
  });
}

if (require.main === module) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT must be an integer between 1 and 65535');
    process.exit(1);
  }
  const server = createServer();
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE'
      ? `Port ${port} is occupied. Set PORT to another number.` : error.message);
    process.exitCode = 1;
  });
  server.listen(port, host, () => console.log(`Portau Lens is running at http://${host}:${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}

module.exports = { createServer };
