// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const manifest = 'AIRBRIDGE.SHA256';
export function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function files(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const path = prefix + entry.name;
      if (entry.isFile()) return [path];
      if (!entry.isDirectory()) throw new Error('Unsafe output entry: ' + path);
      return [path + '/', ...files(join(dir, entry.name), path + '/')];
    })
    .sort();
}

function fingerprint(dir, layout) {
  return layout
    .slice()
    .sort()
    .map((name) => sha256File(join(dir, name)) + '  ' + name + '\n')
    .join('');
}

// An extracted package with edited XML, logs or user files is never disposable.
function check(dir, layout) {
  const st = lstatSync(dir, { throwIfNoEntry: false });
  if (!st) return false;
  if (!st.isDirectory() || st.isSymbolicLink()) throw new Error('Unsafe output: ' + dir);
  const entries = files(dir);
  if (entries.length === 0) return true;
  const expected = new Set([manifest, ...layout]);
  for (const path of layout) {
    for (let i = path.indexOf('/'); i !== -1; i = path.indexOf('/', i + 1))
      expected.add(path.slice(0, i + 1));
  }
  if (
    entries.length !== expected.size ||
    entries.some((path) => !expected.has(path)) ||
    readFileSync(join(dir, manifest), 'utf8') !== fingerprint(dir, layout)
  ) {
    throw new Error(
      'Refusing to replace unrecognized or modified output. Choose a new directory: ' + dir,
    );
  }
  return true;
}

export function publish(output, layout, build) {
  output = resolve(output);
  const repo = realpathSync(fileURLToPath(new URL('../../', import.meta.url)));
  const parent = dirname(output);
  if (parent === output) throw new Error('Unsafe output root');
  mkdirSync(parent, { recursive: true });
  const actual = join(realpathSync(parent), relative(parent, output));
  for (const protectedDir of [realpathSync(process.cwd()), repo]) {
    const rel = relative(actual, protectedDir);
    if (!rel || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)))
      throw new Error('Unsafe output ancestor: ' + actual);
  }
  check(actual, layout);
  const work = mkdtempSync(join(dirname(actual), '.airbridge-'));
  const next = join(work, 'package'),
    old = join(work, 'previous');
  let preserve = false;
  try {
    mkdirSync(next);
    build(next);
    for (const file of layout) {
      const stat = lstatSync(join(next, file));
      if (!stat.isFile() || !stat.size) throw new Error('Missing or empty package file: ' + file);
    }
    writeFileSync(join(next, manifest), fingerprint(next, layout));
    check(next, layout);
    if (check(actual, layout)) renameSync(actual, old);
    try {
      if (existsSync(old)) check(old, layout);
      renameSync(next, actual);
    } catch (error) {
      if (existsSync(old)) {
        preserve = true;
        try {
          renameSync(old, actual);
          preserve = false;
        } catch {
          throw new Error('Previous output preserved at ' + old, { cause: error });
        }
      }
      throw error;
    }
  } finally {
    if (!preserve) rmSync(work, { recursive: true, force: true });
  }
}
