// The storage port. Core reads and writes text files through this interface
// only; adapters (memory, Node fs, Android folder) implement it and must pass
// contract.suite.js.
//
// Paths are relative to the profile folder, use '/', and may not escape it.

/**
 * @typedef {object} Store
 * @property {(path: string) => Promise<string|null>} readText null if missing
 * @property {(path: string, text: string) => Promise<void>} writeText atomic; creates folders
 * @property {(dir: string) => Promise<{name: string, isDir: boolean}[]>} list sorted; '' = root; missing = []
 * @property {(path: string) => Promise<void>} remove no error if missing
 * @property {(from: string, to: string) => Promise<void>} rename fails if `to` exists
 */

/** Throws unless `path` is a safe relative path. `allowRoot` permits '' (for list). */
export function checkPath(path, allowRoot = false) {
  if (allowRoot && path === '') return path;
  const ok = typeof path === 'string' && path !== '' && !path.startsWith('/') && !path.includes('\\')
    && path.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
  if (!ok) throw new Error(`Invalid path: "${path}"`);
  return path;
}
