/**
 * Resolves a public asset path against Vite's configured `BASE_URL` so builds
 * work cleanly at both root domains (`/`) and subpath/iframe hosts (`./`).
 */
export function assetUrl(
  path: string,
  baseUrl: string = import.meta.env.BASE_URL ?? './',
): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const normalizedPath = path.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}
