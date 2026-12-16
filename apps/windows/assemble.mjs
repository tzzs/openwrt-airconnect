#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 tzzs
//
// Assemble the Windows test package from the pinned upstream AirConnect archive.
//
// Usage:
//   node apps/windows/assemble.mjs [--output DIR] [--archive ZIP]
//
// The upstream pin (version, archive name, URL and SHA-256) is not repeated
// here: it is read from packages/airconnect-engine/Makefile, the recipe that
// owns it. A second copy would silently drift from what the router ships.
//
import { execFileSync } from 'node:child_process';
import { manifest, publish, sha256File } from './output.mjs';
import {
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';

import { basename, dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const MAKEFILE = join(ROOT, 'packages/airconnect-engine/Makefile');

const layout = JSON.parse(readFileSync(join(HERE, 'files/layout.json'), 'utf8'));
const ENGINE_FILES = Object.fromEntries(
  Object.entries(layout.engines).map(([id, info]) => [id, info.root + '-static.exe']),
);
const CODEC = /^(wav|pcm|flac(?::[0-9])?|(?:mp3|aac)(?::[1-9][0-9]{1,2})?)$/;
const LATENCY = /^(0|[1-9][0-9]{0,4}):(0|[1-9][0-9]{0,4})$/;
const LOG_LEVELS = ['error', 'warn', 'info', 'debug'];

// Read the upstream pin out of the OpenWrt recipe.
//
// The recipe writes $(PKG_VERSION) inside PKG_SOURCE and PKG_SOURCE_URL, so
// the placeholders are expanded here rather than duplicated as literals.
function readPin(makefileText) {
  const values = {};
  for (const line of String(makefileText).split(/\r?\n/)) {
    const match = line.match(/^(PKG_VERSION|PKG_SOURCE|PKG_SOURCE_URL|PKG_HASH):=\s*(\S+)\s*$/);
    if (match) values[match[1]] = match[2];
  }
  for (const key of ['PKG_VERSION', 'PKG_SOURCE', 'PKG_SOURCE_URL', 'PKG_HASH']) {
    if (!values[key]) throw new Error(`${MAKEFILE}: missing ${key}`);
  }
  const expand = (value) => value.replaceAll('$(PKG_VERSION)', values.PKG_VERSION);
  return {
    version: values.PKG_VERSION,
    source: expand(values.PKG_SOURCE),
    url: expand(values.PKG_SOURCE_URL),
    sha256: values.PKG_HASH,
  };
}

function upstreamArchiveUrl(pin) {
  return pin.url + pin.source;
}

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function element(lines, indent, tag, value) {
  lines.push(`${indent}<${tag}>${escapeXml(value)}</${tag}>`);
}

// Render the engine XML the same way airconnect-manager's config.uc does, but
// for a standalone Windows install: no <binding>, because a Linux interface
// name means nothing here and upstream auto-detects when it is absent.
//
// Options are validated, not trusted: this runs at a package boundary where a
// typo would otherwise be written into the XML and only fail at engine start.
function renderConfig(engine, options = {}) {
  if (!Object.hasOwn(layout.engines, engine)) throw new Error(`unknown engine: ${engine}`);
  const settings = {
    codec: 'flac',
    latency: '1000:2000',
    metadata: true,
    flush: true,
    drift: false,
    maxVolume: 100,
    mediaVolume: 0.5,
    logLevel: 'info',
    ...options,
  };
  const [codec, rate] = String(settings.codec).split(':');
  if (
    typeof settings.codec !== 'string' ||
    !CODEC.test(settings.codec) ||
    (rate && codec !== 'flac' && (+rate < (codec === 'mp3' ? 32 : 16) || +rate > 320))
  )
    throw new Error(`invalid codec: ${settings.codec}`);
  if (engine === 'cast' && settings.codec === 'pcm') throw new Error('pcm is UPnP only');
  const latency = LATENCY.exec(settings.latency);
  if (!latency || Number(latency[1]) > 10000 || Number(latency[2]) > 10000) {
    throw new Error(`invalid latency: ${settings.latency} (expected RTP:HTTP in 0..10000)`);
  }
  if (!Number.isInteger(settings.maxVolume) || settings.maxVolume < 1 || settings.maxVolume > 100) {
    throw new Error(`invalid maxVolume: ${settings.maxVolume}`);
  }
  if (
    !Number.isFinite(settings.mediaVolume) ||
    settings.mediaVolume < 0 ||
    settings.mediaVolume > 1
  ) {
    throw new Error(`invalid mediaVolume: ${settings.mediaVolume}`);
  }
  if (!LOG_LEVELS.includes(settings.logLevel))
    throw new Error(`invalid logLevel: ${settings.logLevel}`);

  const { root, volume, extra, defaultExtra } = layout.engines[engine];
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', `<${root}>`];
  for (const tag of ['main_log', engine + '_log', 'util_log']) {
    element(lines, '  ', tag, settings.logLevel);
  }
  lines.push('  <common>');
  element(lines, '    ', 'enabled', 1);
  element(lines, '    ', 'codec', settings.codec);
  element(lines, '    ', 'latency', settings.latency);
  element(lines, '    ', volume, engine === 'upnp' ? settings.maxVolume : settings.mediaVolume);
  element(lines, '    ', 'metadata', settings.metadata ? 1 : 0);
  element(lines, '    ', 'flush', settings.flush ? 1 : 0);
  element(lines, '    ', 'drift', settings.drift ? 1 : 0);
  element(lines, '    ', extra, defaultExtra);
  lines.push('  </common>', `</${root}>`);
  return lines.join('\n') + '\n';
}

// The package layout, as relative paths. Tests assert the assembled tree
// against this instead of hard-coding a second file list.
function planLayout() {
  return [
    ...layout.launcher,
    ...layout.documents,
    ...Object.values(ENGINE_FILES).map((name) => 'bin/' + name),
    ...Object.values(layout.engines).map((e) => 'config/' + e.root + '.xml'),
    manifest,
  ];
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--archive' || arg === '--output') {
      const value = argv[++i];
      if (value == null || value.trim() === '' || value.startsWith('--'))
        throw new Error(`${arg} needs a value`);
      options[arg.slice(2)] = value;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return options;
}

async function download(url, target, pin) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || response.body == null) {
    throw new Error(`download failed: ${url} (HTTP ${response.status})`);
  }
  const work = mkdtempSync(join(dirname(target), '.download-'));
  try {
    const partial = join(work, 'archive');
    await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
    if (sha256File(partial) !== pin.sha256) throw new Error('download sha256 mismatch');
    renameSync(partial, target);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function extractArchive(archive, destination) {
  const engines = Object.values(ENGINE_FILES);
  // Windows and macOS ship bsdtar. GNU tar on Linux cannot read ZIP.
  const tools =
    process.platform === 'win32' || process.platform === 'darwin'
      ? ['tar', 'unzip']
      : ['bsdtar', 'unzip'];
  for (const tool of tools) {
    try {
      execFileSync(
        tool,
        tool === 'unzip'
          ? ['-q', archive, ...engines, '-d', destination]
          : ['-xf', archive, '-C', destination, ...engines],
        { stdio: 'pipe' },
      );
      return;
    } catch (error) {
      if (error.code !== 'ENOENT')
        throw new Error(
          'cannot extract ' + archive + ': ' + (error.stderr?.toString().trim() || error.message),
        );
    }
  }
  throw new Error('ZIP support requires bsdtar or unzip');
}

function verifyEngine(file, notices) {
  const pe = readFileSync(file),
    offset = pe.readUInt32LE(0x3c);
  if (
    pe.readUInt16LE() !== 0x5a4d ||
    pe.readUInt32LE(offset) !== 0x4550 ||
    pe.readUInt16LE(offset + 4) !== 0x14c ||
    pe.readUInt16LE(offset + 24) !== 0x10b ||
    !pe.includes('VCRUNTIME140.dll') ||
    !notices.includes(sha256File(file) + '  ' + basename(file))
  )
    throw new Error('Unexpected Windows x86 engine or outdated notices: ' + file);
}

async function main(argv) {
  const options = parseArgs(argv);
  if (options.help) {
    process.stdout.write('usage: node apps/windows/assemble.mjs [--output DIR] [--archive ZIP]\n');
    return;
  }
  const pin = readPin(readFileSync(MAKEFILE, 'utf8'));
  const archive = resolve(options.archive ?? join(ROOT, '.cache', pin.source));
  if (!existsSync(archive)) {
    mkdirSync(dirname(archive), { recursive: true });
    process.stderr.write(`downloading ${upstreamArchiveUrl(pin)}\n`);
    await download(upstreamArchiveUrl(pin), archive, pin);
  }
  const actual = sha256File(archive);
  if (actual !== pin.sha256) {
    throw new Error(
      `sha256 mismatch for ${archive}\n  expected ${pin.sha256}\n  actual   ${actual}`,
    );
  }

  const output = resolve(options.output ?? join(ROOT, 'dist/windows'));
  publish(
    output,
    planLayout().filter((name) => name !== manifest),
    (dir) => {
      const bin = join(dir, 'bin');
      mkdirSync(bin);
      mkdirSync(join(dir, 'config'));
      extractArchive(archive, bin);
      for (const name of [...layout.launcher, 'THIRD-PARTY-NOTICES'])
        copyFileSync(join(HERE, 'files', name), join(dir, name));
      copyFileSync(join(ROOT, 'LICENSE'), join(dir, 'LICENSE'));
      copyFileSync(
        join(ROOT, 'packages/airconnect-engine/files/UPSTREAM-LICENSE'),
        join(dir, 'UPSTREAM-LICENSE'),
      );
      const notices = readFileSync(join(dir, 'THIRD-PARTY-NOTICES'), 'utf8');
      for (const [id, info] of Object.entries(layout.engines)) {
        verifyEngine(join(bin, ENGINE_FILES[id]), notices);
        writeFileSync(join(dir, 'config', info.root + '.xml'), renderConfig(id));
      }
      writeFileSync(
        join(dir, 'VERSION.txt'),
        [
          `AirBridge for Windows x86 ${JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version}`,
          `Upstream AirConnect ${pin.version} (${Object.values(ENGINE_FILES).join(', ')})`,
          `Upstream archive ${pin.source} sha256 ${pin.sha256}`,
          '',
        ].join('\n'),
      );
    },
  );
  const written = planLayout();
  process.stdout.write(`assembled ${written.length} files in ${output}\n`);
  for (const path of written) process.stdout.write(`  ${path}\n`);
}

const invoked =
  process.argv[1] != null && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (invoked) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`assemble: ${error.message}\n`);
    process.exitCode = 1;
  });
}

export { ENGINE_FILES, planLayout, readPin, renderConfig, sha256File, upstreamArchiveUrl };
