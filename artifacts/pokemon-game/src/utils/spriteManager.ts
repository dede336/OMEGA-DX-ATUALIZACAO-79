const LS_PREFIX = "custom_sprite_";

export function getSpriteKey(path: string): string {
  return path.replace(/\//g, "_").replace(".png", "");
}

export function getCustomSpriteUrl(path: string): string | null {
  try {
    return localStorage.getItem(LS_PREFIX + getSpriteKey(path)) || null;
  } catch {
    return null;
  }
}

export function setCustomSprite(path: string, dataUrl: string): void {
  try {
    localStorage.setItem(LS_PREFIX + getSpriteKey(path), dataUrl);
  } catch (e) {
    console.warn("Could not save custom sprite:", e);
  }
}

export function clearCustomSprite(path: string): void {
  try {
    localStorage.removeItem(LS_PREFIX + getSpriteKey(path));
  } catch {}
}

export function hasCustomSprite(path: string): boolean {
  return getCustomSpriteUrl(path) !== null;
}

export function resolveSpriteUrl(base: string, path: string): string {
  const custom = getCustomSpriteUrl(path);
  return custom ?? `${base}pokeemerald/sprites/${path}`;
}

export async function exportSpriteAsBlob(base: string, path: string): Promise<Blob> {
  const custom = getCustomSpriteUrl(path);
  if (custom) {
    const res = await fetch(custom);
    return res.blob();
  }
  const res = await fetch(`${base}pokeemerald/sprites/${path}`);
  return res.blob();
}
