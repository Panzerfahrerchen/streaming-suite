import fs from 'fs';
import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css':   'text/css; charset=utf-8',
  '.js':     'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':   'image/png',
  '.jpg':   'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg':   'image/svg+xml',
  '.ico':   'image/x-icon',
  '.ttf':   'font/ttf',
  '.woff2': 'font/woff2',
  '.webm': 'video/webm',
  '.mp3':   'audio/mpeg',
  '.wav':   'audio/wav',
  '.ogg':   'audio/ogg',
  '.m4a':   'audio/mp4'
};

// Parse "bytes=a-b" / "bytes=a-" / "bytes=-n" against a file size.
// Returns {start, end} (inclusive), or null when unsatisfiable / malformed.
function parseRange(header: string | undefined, size: number): { start: number; end: number } | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start: number;
  let end: number;
  if (m[1] === '') {                       // suffix: the last n bytes
    const n = Number(m[2]);
    if (n === 0) return null;
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  return start >= size || start > end ? null : { start, end };
}

// Static file with MIME type and byte-range support (browsers need ranges to loop and
// seek <video>).
function serveFile(req: Pick<IncomingMessage, 'headers'>, res: ServerResponse, filePath: string): void {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const size = stat.size;
    const wanted = req.headers && req.headers.range;

    if (wanted) {
      const range = parseRange(wanted, size);
      if (!range) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size });
        res.end();
        return;
      }
      res.writeHead(206, {
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        'Content-Range': 'bytes ' + range.start + '-' + range.end + '/' + size,
        'Content-Length': range.end - range.start + 1
      });
      fs.createReadStream(filePath, range).pipe(res);
      return;
    }

    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(filePath).pipe(res);
  });
}

export { serveFile, MIME };
