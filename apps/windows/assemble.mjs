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
// The archive is downloaded to .cache/ when it is not already there, verified
// against PKG_HASH, and only then extracted. The Windows engines are the
// -static.exe variants: the upstream README requires Microsoft's VC++
// redistributable and two DLLs for the dynamic ones, while the static builds
// carry their libraries. A package the user can double-click must not depend
// on a separately installed runtime.
//
// This script only writes the package directory. Zipping is one line on each
// platform (Compress-Archive on Windows, zip elsewhere) and is done by the
// caller so the artifact layout stays inspectable.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const MAKEFILE = join(ROOT, 'packages/airconnect-engine/Makefile');

// The archive ships both engines. -static: no VC++ redistributable or loose
// DLLs, which is the difference between "unzip and run" and a support ticket.
const ENGINE_FILES = {
  upnp: 'airupnp-static.exe',
  cast: 'aircast-static.exe',
};

// Files copied verbatim from apps/windows/files into the package root.
const PACKAGE_FILES = ['AirBridge.cmd', 'AirBridge.ps1', 'AirBridge.Core.psm1', 'README.txt'];

// Licence material that must travel with the binaries. Both files already
// ship in the OpenWrt engine package; the Windows package is a second
// distribution of the same binaries and needs the same notices.
const NOTICE_FILES = [
  ['packages/airconnect-engine/files/UPSTREAM-LICENSE', 'UPSTREAM-LICENSE'],
  ['packages/airconnect-engine/files/THIRD-PARTY-NOTICES', 'THIRD-PARTY-NOTICES'],
];

const CODEC = /^(wav|pcm|flac(:[0-9])?|mp3(:([1-9][0-9]{1,2}))?|aac(:([1-9][0-9]{1,2}))?)$/;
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

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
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
  if (engine !== 'upnp' && engine !== 'cast') throw new Error(`unknown engine: ${engine}`);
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
  if (!CODEC.test(settings.codec)) throw new Error(`invalid codec: ${settings.codec}`);
  if (engine === 'cast' && settings.codec === 'pcm') throw new Error('pcm is UPnP only');
  const latency = LATENCY.exec(settings.latency);
  if (!latency || Number(latency[1]) > 10000 || Number(latency[2]) > 10000) {
    throw new Error(`invalid latency: ${settings.latency} (expected RTP:HTTP in 0..10000)`);
  }
  if (!Number.isInteger(settings.maxVolume) || settings.maxVolume < 1 || settings.maxVolume > 100) {
    throw new Error(`invalid maxVolume: ${settings.maxVolume}`);
  }
  if (!(settings.mediaVolume >= 0 && settings.mediaVolume <= 1)) {
    throw new Error(`invalid mediaVolume: ${settings.mediaVolume}`);
  }
  if (!LOG_LEVELS.includes(settings.logLevel))
    throw new Error(`invalid logLevel: ${settings.logLevel}`);

  const root = engine === 'upnp' ? 'airupnp' : 'aircast';
  const lines = ['<?xml version="1.0" encoding="UTF-8"?>', `<${root}>`];
  for (const tag of ['main_log', engine === 'upnp' ? 'upnp_log' : 'cast_log', 'util_log']) {
    element(lines, '  ', tag, settings.logLevel);
  }
  lines.push('  <common>');
  element(lines, '    ', 'enabled', 1);
  element(lines, '    ', 'codec', settings.codec);
  element(lines, '    ', 'latency', settings.latency);
  element(
    lines,
    '    ',
    engine === 'upnp' ? 'max_volume' : 'media_volume',
    engine === 'upnp' ? settings.maxVolume : settings.mediaVolume,
  );
  element(lines, '    ', 'metadata', settings.metadata ? 1 : 0);
  element(lines, '    ', 'flush', settings.flush ? 1 : 0);
  element(lines, '    ', 'drift', settings.drift ? 1 : 0);
  if (engine === 'upnp') element(lines, '    ', 'http_length', -1);
  else element(lines, '    ', 'stop_receiver', 0);
  lines.push('  </common>', `</${root}>`);
  return lines.join('\n') + '\n';
}

// The package layout, as relative paths. Tests assert the assembled tree
// against this instead of hard-coding a second file list.
function planLayout() {
  return [
    'AirBridge.cmd',
    'AirBridge.ps1',
    'AirBridge.Core.psm1',
    'README.txt',
    'VERSION.txt',
    'UPSTREAM-LICENSE',
    'THIRD-PARTY-NOTICES',
    ...Object.values(ENGINE_FILES).map((name) => `bin/${name}`),
    'config/airupnp.xml',
    'config/aircast.xml',
  ];
}

function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--archive' || arg === '--output') {
      const value = argv[++i];
      if (value == null || value === '') throw new Error(`${arg} needs a value`);
      options[arg.slice(2)] = value;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return options;
}

async function download(url, target) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || response.body == null) {
    throw new Error(`download failed: ${url} (HTTP ${response.status})`);
  }
  const partial = `${target}.part`;
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
  renameSync(partial, target);
}

function extractArchive(archive, destination) {
  // tar is bsdtar on macOS and on Windows 10+, and reads zip on both. One code
  // path instead of a platform switch; a failure names the archive.
  try {
    execFileSync('tar', ['-xf', archive, '-C', destination], { stdio: 'pipe' });
  } catch (error) {
    const detail = error.stderr?.toString().trim() || error.message;
    throw new Error(`cannot extract ${archive}: ${detail}`);
  }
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
    await download(upstreamArchiveUrl(pin), archive);
  }
  const actual = sha256File(archive);
  if (actual !== pin.sha256) {
    throw new Error(
      `sha256 mismatch for ${archive}\n  expected ${pin.sha256}\n  actual   ${actual}`,
    );
  }

  const output = resolve(options.output ?? join(ROOT, 'dist/windows'));
  rmSync(output, { recursive: true, force: true });
  mkdirSync(join(output, 'bin'), { recursive: true });
  mkdirSync(join(output, 'config'), { recursive: true });

  const staging = mkdtempSync(join(tmpdir(), 'airconnect-win-'));
  try {
    extractArchive(archive, staging);
    for (const name of Object.values(ENGINE_FILES)) {
      const source = join(staging, name);
      if (!existsSync(source)) throw new Error(`${pin.source} does not contain ${name}`);
      copyFileSync(source, join(output, 'bin', name));
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }

  for (const name of PACKAGE_FILES) {
    const source = join(HERE, 'files', name);
    if (!existsSync(source)) throw new Error(`missing package file: ${source}`);
    copyFileSync(source, join(output, name));
  }
  for (const [source, name] of NOTICE_FILES) {
    copyFileSync(join(ROOT, source), join(output, name));
  }

  writeFileSync(join(output, 'config/airupnp.xml'), renderConfig('upnp'));
  writeFileSync(join(output, 'config/aircast.xml'), renderConfig('cast'));
  writeFileSync(
    join(output, 'VERSION.txt'),
    [
      `AirBridge for Windows ${JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version}`,
      `Upstream AirConnect ${pin.version} (${Object.values(ENGINE_FILES).join(', ')})`,
      `Upstream archive ${pin.source} sha256 ${pin.sha256}`,
      '',
    ].join('\n'),
  );

  const written = planLayout().filter((path) => existsSync(join(output, path)));
  const missing = planLayout().filter((path) => !existsSync(join(output, path)));
  if (missing.length) throw new Error(`package is incomplete: ${missing.join(', ')}`);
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
