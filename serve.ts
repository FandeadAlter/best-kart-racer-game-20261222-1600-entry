// Pasar Malam GP local preview server.
//
// The whole game is plain files under game/, so previewing it only needs
// something that hands those files to a browser with sensible content types.
// Run `node serve.ts` (optionally `--port 9000`) and open the printed URL.
// It binds to loopback only and refuses to wander outside game/.

import { readFile } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const gameDir = fileURLToPath(new URL('./game/', import.meta.url));

// Extension -> Content-Type for everything a static canvas game might ship.
const contentTypes = new Map<string, string>([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.wasm', 'application/wasm'],
  ['.glb', 'model/gltf-binary'],
  ['.gltf', 'model/gltf+json'],
  ['.bin', 'application/octet-stream'],
  ['.wav', 'audio/wav'],
  ['.mp3', 'audio/mpeg'],
  ['.ogg', 'audio/ogg'],
]);

function pickPort(argv: string[]): number {
  const fallback = 8080;
  let raw: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port') raw = argv[i + 1];
    else if (argv[i].startsWith('--port=')) raw = argv[i].slice('--port='.length);
  }
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535 ? parsed : fallback;
}

type Lookup =
  | { kind: 'file'; diskPath: string }
  | { kind: 'refuse'; status: number; message: string };

// Turn a request target into a path inside gameDir, or explain why not.
function lookup(rawUrl: string | undefined): Lookup {
  let decoded: string;
  try {
    decoded = decodeURIComponent(new URL(rawUrl ?? '/', 'http://127.0.0.1').pathname);
  } catch {
    return { kind: 'refuse', status: 400, message: 'bad request' };
  }
  const wanted = decoded.endsWith('/') ? `${decoded}index.html` : decoded;
  // Resolve relative to gameDir ('.' + '/js/main.js'), then verify containment
  // so '../serve.ts' style requests can never escape the game folder.
  const diskPath = resolve(gameDir, `.${wanted}`);
  const root = resolve(gameDir);
  if (diskPath !== root && !diskPath.startsWith(root + sep)) {
    return { kind: 'refuse', status: 403, message: 'forbidden' };
  }
  return { kind: 'file', diskPath };
}

function refuse(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(message);
}

const port = pickPort(process.argv.slice(2));

createServer(async (req, res) => {
  const found = lookup(req.url);
  if (found.kind === 'refuse') {
    refuse(res, found.status, found.message);
    return;
  }
  let bytes: Buffer;
  try {
    bytes = await readFile(found.diskPath);
  } catch {
    // Missing file, or a directory requested without a trailing slash.
    refuse(res, 404, 'not found');
    return;
  }
  res.writeHead(200, {
    'content-type': contentTypes.get(extname(found.diskPath).toLowerCase()) ?? 'application/octet-stream',
    'content-length': bytes.length,
    'cache-control': 'no-store',
  });
  res.end(bytes);
}).listen(port, '127.0.0.1', () => {
  console.log(`Pasar Malam GP preview: http://localhost:${port}/  (serving game/)`);
});
