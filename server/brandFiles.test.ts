import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { createBrandFiles, resolveBrandFile } from './brandFiles.js';

let root: string;
let server: http.Server;
let base: string;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64, 2)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-'));
  const brand = createBrandFiles({ root });
  server = http.createServer((req, res) => {
    if (!brand.route(req, res, new URL(req.url as string, 'http://localhost'))) { res.writeHead(404); res.end(); }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
});
afterEach(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  fs.rmSync(root, { recursive: true, force: true });
});

const upload = (kind: string, name: string, body: Buffer) =>
  fetch(`${base}/api/brand/upload?kind=${kind}&name=${encodeURIComponent(name)}`, { method: 'POST', body: new Uint8Array(body), headers: { 'Content-Type': 'application/octet-stream' } });

describe('brand uploads', () => {
  it('stores a logo under public/brand/logo and answers with its file name', async () => {
    const res = await upload('logo', 'My Logo.PNG', PNG);
    expect(res.status).toBe(200);
    const { file } = await res.json() as { file: string };
    expect(file).toMatch(/^logo-\d+\.png$/);
    expect(fs.readFileSync(path.join(root, 'public', 'brand', 'logo', file)).equals(PNG)).toBe(true);
    expect(resolveBrandFile(root, 'logo', file)).toBe(path.join(root, 'public', 'brand', 'logo', file));
  });

  it('a new upload replaces the old file of that folder', async () => {
    const a = await (await upload('logo', 'a.png', PNG)).json() as { file: string };
    await new Promise((r) => setTimeout(r, 5));
    const b = await (await upload('logo', 'b.png', PNG)).json() as { file: string };
    expect(fs.readdirSync(path.join(root, 'public', 'brand', 'logo'))).toEqual([b.file]);
    expect(a.file).not.toBe(b.file);
  });

  it('accepts a WebM as the background video, and an image as the background image', async () => {
    expect((await upload('background-video', 'loop.webm', WEBM)).status).toBe(200);
    expect((await upload('background-image', 'bg.png', PNG)).status).toBe(200);
    expect(fs.readdirSync(path.join(root, 'public', 'brand', 'background'))).toHaveLength(1); // the latest replaces the first
  });

  it.each([
    ['logo', 'logo.svg', SVG],
    ['logo', 'logo.png', SVG], // an SVG renamed to .png
    ['logo', 'logo.gif', PNG],
    ['background-video', 'loop.mp4', WEBM],
    ['background-video', 'loop.webm', PNG],
    ['background-image', 'bg.webm', WEBM]
  ])('refuses %s %s with the wrong type', async (kind, name, body) => {
    let status = 0;
    try { status = (await upload(kind, name, body)).status; } catch (e) { status = 400; } // the server may drop the connection
    expect(status).toBe(400);
    const dir = path.join(root, 'public', 'brand', kind === 'logo' ? 'logo' : 'background');
    expect(fs.existsSync(dir) ? fs.readdirSync(dir) : []).toEqual([]); // nothing stays on disk, not even a temp file
  });

  it('refuses an unknown kind', async () => {
    expect((await upload('sounds', 'x.png', PNG)).status).toBe(400);
  });

  it('refuses a request from another origin', async () => {
    const res = await fetch(`${base}/api/brand/upload?kind=logo&name=a.png`, { method: 'POST', body: new Uint8Array(PNG), headers: { Origin: 'https://evil.example' } });
    expect(res.status).toBe(403);
  });

  it('deletes the files of a kind', async () => {
    await upload('logo', 'a.png', PNG);
    const res = await fetch(`${base}/api/brand/upload?kind=logo`, { method: 'DELETE' });
    expect(res.status).toBe(200);
    expect(fs.readdirSync(path.join(root, 'public', 'brand', 'logo'))).toEqual([]);
  });
});

describe('resolveBrandFile', () => {
  it.each(['../x.png', 'a/b.png', '..', '', 'x.svg', 'x.exe'])('refuses %j', (name) => {
    fs.mkdirSync(path.join(root, 'public', 'brand', 'logo'), { recursive: true });
    expect(resolveBrandFile(root, 'logo', name)).toBeNull();
  });
  it('refuses a symlink that points out of the folder', () => {
    const dir = path.join(root, 'public', 'brand', 'logo');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(root, 'secret.png'), PNG);
    fs.symlinkSync(path.join(root, 'secret.png'), path.join(dir, 'link.png'));
    expect(resolveBrandFile(root, 'logo', 'link.png')).toBeNull();
  });
});
