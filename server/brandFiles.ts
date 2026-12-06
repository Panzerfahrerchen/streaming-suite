// The user's own brand files: a logo and a scene background (image or video). They live in public/brand/{logo,background}/
// of the data root, are written here as a stream (a video can be large) and served live, never from dist/ or a release.
// Only the local machine may upload. Images are PNG/JPG/WebP (no SVG: it would be served from the panel's origin and can
// carry script), the video is WebM.
import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import { Transform } from 'stream';
import type { IncomingMessage, ServerResponse } from 'http';
import { originGuard } from './guard.js';

export type BrandKind = 'logo' | 'background-image' | 'background-video';

interface KindSpec { dir: 'logo' | 'background'; exts: string[]; magic: (head: Buffer) => boolean }

const isPng = (b: Buffer) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const isJpeg = (b: Buffer) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isWebp = (b: Buffer) => b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP';
const isWebm = (b: Buffer) => b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
const isImage = (b: Buffer) => isPng(b) || isJpeg(b) || isWebp(b);

export const KINDS: Record<BrandKind, KindSpec> = {
  logo: { dir: 'logo', exts: ['png', 'jpg', 'jpeg', 'webp'], magic: isImage },
  'background-image': { dir: 'background', exts: ['png', 'jpg', 'jpeg', 'webp'], magic: isImage },
  'background-video': { dir: 'background', exts: ['webm'], magic: isWebm }
};

const SERVED_EXT = /\.(png|jpe?g|webp|webm)$/i;
const brandDir = (root: string, dir: string) => path.join(root, 'public', 'brand', dir);

// The absolute path of a served brand file by plain file name, or null. Anything that is not a bare image/video file
// name inside the folder (separators, dot segments, NUL, symlinks pointing elsewhere) is refused.
export function resolveBrandFile(root: string, dir: 'logo' | 'background', name: unknown): string | null {
  if (typeof name !== 'string' || !/^[^/\\\0]+$/.test(name) || name === '.' || name === '..' || !SERVED_EXT.test(name)) return null;
  try {
    const base = fs.realpathSync(brandDir(root, dir));
    const file = fs.realpathSync(path.join(base, name));
    if (!file.startsWith(base + path.sep) || !fs.statSync(file).isFile()) return null;
    return path.join(brandDir(root, dir), name);
  } catch (e) { return null; }
}

// Removes every file of a folder; the uploads replace each other (one logo, one background).
function clearDir(root: string, dir: string, except?: string): void {
  const d = brandDir(root, dir);
  let names: string[] = [];
  try { names = fs.readdirSync(d); } catch (e) { return; }
  for (const n of names) {
    if (n === except || n === '.gitkeep') continue;
    try { fs.rmSync(path.join(d, n), { force: true }); } catch (e) { /* in use: the next upload retries */ }
  }
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

const extOf = (name: string): string => (path.extname(name).replace('.', '') || '').toLowerCase();

// Checks the first bytes of the stream against the kind's signature before anything is written.
function sniff(spec: KindSpec): Transform {
  let checked = false;
  let head = Buffer.alloc(0);
  return new Transform({
    transform(chunk: Buffer, _enc, cb) {
      if (checked) { cb(null, chunk); return; }
      head = Buffer.concat([head, chunk]);
      if (head.length < 12) { cb(); return; } // wait for enough bytes to tell
      checked = true;
      if (!spec.magic(head)) { cb(new Error('wrong file type')); return; }
      const out = head;
      head = Buffer.alloc(0);
      cb(null, out);
    },
    flush(cb) {
      if (checked) { cb(); return; }
      if (head.length && spec.magic(head)) { this.push(head); cb(); } else cb(new Error('wrong file type'));
    }
  });
}

// POST /api/brand/upload?kind=<kind>&name=<original file name>  (body: the file itself)
// DELETE /api/brand/upload?kind=<kind>  (removes the file(s) of that kind's folder)
// Response: { file } for an upload, { ok: true } for a delete. The caller stores `file` in state.
export function createBrandFiles({ root }: { root: string }) {
  return {
    route(req: IncomingMessage, res: ServerResponse, parsed: URL): boolean {
      if (parsed.pathname !== '/api/brand/upload') return false;
      if (req.method !== 'POST' && req.method !== 'DELETE') return false;
      const denied = originGuard(req);
      if (denied) { json(res, denied[0], { error: denied[1] }); return true; }
      const kind = parsed.searchParams.get('kind') as BrandKind | null;
      const spec = kind && Object.prototype.hasOwnProperty.call(KINDS, kind) ? KINDS[kind] : null;
      if (!kind || !spec) { json(res, 400, { error: 'unknown kind' }); return true; }

      if (req.method === 'DELETE') {
        if (kind === 'logo') clearDir(root, 'logo');
        else clearDir(root, 'background');
        json(res, 200, { ok: true });
        return true;
      }

      const ext = extOf(parsed.searchParams.get('name') || '');
      if (!spec.exts.includes(ext)) { json(res, 400, { error: 'file type not allowed' }); req.resume(); return true; }
      const dir = brandDir(root, spec.dir);
      fs.mkdirSync(dir, { recursive: true });
      const file = `${kind}-${Date.now()}.${ext === 'jpeg' ? 'jpg' : ext}`;
      const tmp = path.join(dir, '.upload-' + Math.random().toString(36).slice(2));
      pipeline(req, sniff(spec), fs.createWriteStream(tmp))
        .then(() => {
          fs.renameSync(tmp, path.join(dir, file));
          clearDir(root, spec.dir, file); // the new file replaces the old one
          json(res, 200, { file });
        })
        .catch((e: Error) => {
          fs.rmSync(tmp, { force: true });
          json(res, e.message === 'wrong file type' ? 400 : 500, { error: e.message === 'wrong file type' ? 'file content does not match its type' : 'upload failed' });
        });
      return true;
    }
  };
}
