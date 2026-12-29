/**
 * Enables the Tweakpane physics/debug sandbox drawer only when explicitly
 * requested via URL query parameter (`?sandbox=1` or `?sandbox=true`).
 */
export function isSandboxEnabled(search: string = ''): boolean {
  const params = new URLSearchParams(search);
  const raw = params.get('sandbox')?.trim().toLowerCase();
  return raw === '1' || raw === 'true';
}
