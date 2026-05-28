import path from 'path'
import fs from 'fs'

export interface FrontendDistResult {
  distPath: string
  indexPath: string
  found: boolean
  source: string
  checkedCandidates: string[]
}

/**
 * Resolves the frontend dist directory robustly across build layouts:
 *   ts-node dev  : __dirname = .../backend/src       → ../../frontend/dist
 *   prod dist/   : __dirname = /app/backend/dist     → ../../frontend/dist
 *   prod dist/src: __dirname = /app/backend/dist/src → ../../../frontend/dist
 *
 * Resolution priority:
 *   1. FRONTEND_DIST_PATH env var (explicit override)
 *   2. Candidates relative to __dirname (passed in from app.ts — layout-aware)
 *   3. Candidates relative to process.cwd()
 *
 * A path is accepted only when index.html exists inside it.
 */
export function resolveFrontendDistPath(callerDirname: string, cwd = process.cwd()): FrontendDistResult {
  const checkedCandidates: string[] = []

  function probe(p: string): boolean {
    checkedCandidates.push(p)
    return fs.existsSync(path.join(p, 'index.html'))
  }

  // 1. Explicit env override
  const envPath = process.env.FRONTEND_DIST_PATH
  if (envPath) {
    const resolved = path.resolve(envPath)
    if (probe(resolved)) {
      return { distPath: resolved, indexPath: path.join(resolved, 'index.html'), found: true, source: 'FRONTEND_DIST_PATH env', checkedCandidates }
    }
  }

  // 2. Relative to __dirname — covers both dist/src and dist layouts
  for (const rel of ['../../../frontend/dist', '../../frontend/dist', '../frontend/dist']) {
    const resolved = path.resolve(callerDirname, rel)
    if (probe(resolved)) {
      return { distPath: resolved, indexPath: path.join(resolved, 'index.html'), found: true, source: `__dirname + ${rel}`, checkedCandidates }
    }
  }

  // 3. Relative to cwd — useful in test environments (injectable for isolation)
  for (const rel of ['frontend/dist', '../frontend/dist']) {
    const resolved = path.resolve(cwd, rel)
    if (probe(resolved)) {
      return { distPath: resolved, indexPath: path.join(resolved, 'index.html'), found: true, source: `cwd + ${rel}`, checkedCandidates }
    }
  }

  // Not found — return the most likely prod path as a nominal value so callers can log it
  const fallback = path.resolve(callerDirname, '../../frontend/dist')
  return { distPath: fallback, indexPath: path.join(fallback, 'index.html'), found: false, source: 'not found', checkedCandidates }
}
