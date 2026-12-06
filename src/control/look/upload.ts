// Uploads of the user's own brand files (logo, background). The file is streamed to the local server as the request
// body (no multipart, no size limit: it stays on this computer); the server checks the type and returns its stored name.
export type BrandKind = 'logo' | 'background-image' | 'background-video';

export const IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp';
export const VIDEO_ACCEPT = '.webm,video/webm';

export async function uploadBrand(kind: BrandKind, file: File): Promise<string> {
  const res = await fetch(`/api/brand/upload?kind=${kind}&name=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file
  });
  if (!res.ok) {
    let reason = '';
    try { reason = ((await res.json()) as { error?: string }).error || ''; } catch (e) { /* no body */ }
    throw new Error(reason || 'upload failed');
  }
  return ((await res.json()) as { file: string }).file;
}

export async function removeBrand(kind: BrandKind): Promise<void> {
  const res = await fetch(`/api/brand/upload?kind=${kind}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('delete failed');
}
