/**
 * Normalizes asset paths to be relative (./assets/...)
 * ensuring 100% compatibility with Electron's file:// protocol,
 * custom web domains, subpaths, and Vite base configurations.
 */
export function toAssetUrl(path?: string | null): string {
  if (!path) return './assets/app.ico';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  // Convert any leading /assets/... to ./assets/...
  if (path.startsWith('/')) {
    return `.${path}`;
  }
  if (!path.startsWith('./')) {
    return `./${path}`;
  }
  return path;
}
