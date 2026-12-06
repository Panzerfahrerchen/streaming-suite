import { describe, it, expect, beforeAll } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import { serveFile } from './staticFile.js';

let dir;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'static-'));
  writeFileSync(join(dir, 'clip.webm'), Buffer.from('0123456789abcdefghij')); // 20 bytes
  writeFileSync(join(dir, 'page.html'), '<p>hi</p>');
  for (const f of ['a.mp3', 'a.wav', 'a.ogg', 'a.m4a']) writeFileSync(join(dir, f), 'xx');
});

function request(file, range) {
  return new Promise((resolve) => {
    const res = new PassThrough();
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.writeHead = (status, headers) => { res.status = status; res.headers = headers; };
    res.on('end', () => resolve({ status: res.status, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    serveFile({ headers: range ? { range } : {} }, res, join(dir, file));
  });
}

describe('serveFile', () => {
  it('serves .webm as video/webm and advertises byte ranges', async () => {
    const r = await request('clip.webm');
    expect(r.status).toBe(200);
    expect(r.headers['Content-Type']).toBe('video/webm');
    expect(r.headers['Accept-Ranges']).toBe('bytes');
    expect(r.headers['Content-Length']).toBe(20);
    expect(r.body).toBe('0123456789abcdefghij');
  });
  it('answers a bounded Range with 206 and exactly those bytes', async () => {
    const r = await request('clip.webm', 'bytes=2-5');
    expect(r.status).toBe(206);
    expect(r.headers['Content-Range']).toBe('bytes 2-5/20');
    expect(r.body).toBe('2345');
  });
  it('answers an open-ended Range', async () => {
    const r = await request('clip.webm', 'bytes=15-');
    expect(r.status).toBe(206);
    expect(r.headers['Content-Range']).toBe('bytes 15-19/20');
    expect(r.body).toBe('fghij');
  });
  it('answers a suffix Range', async () => {
    const r = await request('clip.webm', 'bytes=-3');
    expect(r.status).toBe(206);
    expect(r.body).toBe('hij');
  });
  it('rejects an unsatisfiable Range with 416', async () => {
    const r = await request('clip.webm', 'bytes=50-60');
    expect(r.status).toBe(416);
    expect(r.headers['Content-Range']).toBe('bytes */20');
  });
  it('still serves html with its type', async () => {
    const r = await request('page.html');
    expect(r.headers['Content-Type']).toMatch(/^text\/html/);
  });
  it('404s a missing file', async () => {
    expect((await request('nope.webm')).status).toBe(404);
  });

  it.each([['a.mp3', 'audio/mpeg'], ['a.wav', 'audio/wav'], ['a.ogg', 'audio/ogg'], ['a.m4a', 'audio/mp4']])('serves %s as %s', async (file, type) => {
    const r = await request(file);
    expect(r.headers['Content-Type']).toBe(type);
  });
});
