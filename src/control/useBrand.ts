import { useEffect, useState } from 'react';
import type { BrandInfo } from '../../shared/types';

// GET /api/brand: where the bundled stinger file lives. null until loaded (or if the call fails).
export function useBrand(): BrandInfo | null {
  const [brand, setBrand] = useState<BrandInfo | null>(null);
  useEffect(() => {
    let live = true;
    // r.json() is the server's /api/brand answer
    fetch('/api/brand').then((r) => (r.ok ? (r.json() as Promise<BrandInfo>) : null)).then((b) => { if (live) setBrand(b); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return brand;
}
