// A Vite (SSR) build of one src/ file for the Node scripts, made again only when a source is newer. Built aside and
// moved in, so runs can share it.
import { readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

/** The newest modification time under these paths (the sources the build is made from). */
export function newest(paths) {
  let most = 0;
  for (const path of paths) {
    const stat = statSync(path);
    if (stat.isDirectory())
      most = Math.max(most, newest(readdirSync(path).map((name) => join(path, name))));
    else most = Math.max(most, stat.mtimeMs);
  }
  return most;
}

/** The built file of `entry` (e.g. src/ai/tune/digest.ts) under .tune/<dirName>/. */
export async function bundleEntry(entry, dirName) {
  const dir = resolve(`.tune/${dirName}`);
  const file = join(dir, basename(entry).replace(/\.ts$/, '.js'));
  let built = 0;
  try {
    built = statSync(file).mtimeMs;
  } catch {}
  if (built > newest(['src', 'package.json'])) return file;
  const { build } = await import('vite');
  const temp = resolve(`.tune/${dirName}-${process.pid}`);
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: { ssr: entry, target: 'node20', outDir: temp, emptyOutDir: true, minify: false },
  });
  rmSync(dir, { recursive: true, force: true });
  renameSync(temp, dir);
  return file;
}
