export async function hashManagerPin(pin: string): Promise<string> {
  const clean = pin.trim();
  if (!clean) return '';
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(`sabaidee-pin:${clean}`);
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback if crypto.subtle unavailable in non-HTTPS LAN context
  }
  // Deterministic fallback hash for insecure HTTP LAN access
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `fb_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function verifyManagerPin(pin: string, expectedHash?: string): Promise<boolean> {
  if (!expectedHash) return false;
  const clean = pin.trim();
  if (!clean) return false;
  if (clean === expectedHash) return true;
  const hashed = await hashManagerPin(clean);
  if (hashed === expectedHash) return true;
  // Also support plain SHA-256 without salt if legacy stored
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clean));
      const rawHex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      if (rawHex === expectedHash) return true;
    }
  } catch {
    // ignore
  }
  return false;
}
