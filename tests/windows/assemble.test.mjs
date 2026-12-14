// SPDX-License-Identifier: MIT
// Copyright (c) 2026 tzzs
//
// Host tests for apps/windows/assemble.mjs. Discovered by scripts/run-tests.sh
// as tests/windows/*.mjs and run with plain node.
//
// These tests cover the pure decisions the assembler makes: the upstream pin it
// reads, the URL it builds, the engine XML it writes, and the layout it claims
// to produce. Extraction and download are exercised by running the assembler
// itself against the real archive, not mocked here.

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  ENGINE_FILES,
  planLayout,
  readPin,
  renderConfig,
  sha256File,
  upstreamArchiveUrl,
} from '../../apps/windows/assemble.mjs';

const MAKEFILE = [
  'PKG_NAME:=airconnect-engine',
  'PKG_VERSION:=1.12.4',
  'PKG_RELEASE:=1',
  'PKG_SOURCE:=AirConnect-$(PKG_VERSION).zip',
  'PKG_SOURCE_URL:=https://example.invalid/releases/download/$(PKG_VERSION)/',
  'PKG_HASH:=0123456789abcdef',
  '',
].join('\n');

test('readPin expands the version placeholders', () => {
  const pin = readPin(MAKEFILE);
  assert.equal(pin.version, '1.12.4');
  assert.equal(pin.source, 'AirConnect-1.12.4.zip');
  assert.equal(pin.url, 'https://example.invalid/releases/download/1.12.4/');
  assert.equal(pin.sha256, '0123456789abcdef');
  assert.equal(
    upstreamArchiveUrl(pin),
    'https://example.invalid/releases/download/1.12.4/AirConnect-1.12.4.zip',
  );
});

test('readPin refuses an incomplete pin', () => {
  assert.throws(() => readPin('PKG_VERSION:=1.0\n'), /missing PKG_SOURCE/);
});

test('renderConfig writes the UPnP engine settings', () => {
  const xml = renderConfig('upnp');
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<airupnp>\n/);
  assert.match(xml, /<main_log>info<\/main_log>/);
  assert.match(xml, /<upnp_log>info<\/upnp_log>/);
  assert.match(xml, /<enabled>1<\/enabled>/);
  assert.match(xml, /<codec>flac<\/codec>/);
  assert.match(xml, /<latency>1000:2000<\/latency>/);
  assert.match(xml, /<max_volume>100<\/max_volume>/);
  assert.match(xml, /<http_length>-1<\/http_length>/);
  assert.doesNotMatch(xml, /media_volume|stop_receiver/);
  assert.match(xml, /<\/airupnp>\n$/);
});

test('renderConfig writes the Cast engine settings', () => {
  const xml = renderConfig('cast', { codec: 'aac:128', mediaVolume: 0.25 });
  assert.match(xml, /^<aircast>/m);
  assert.match(xml, /<cast_log>info<\/cast_log>/);
  assert.match(xml, /<codec>aac:128<\/codec>/);
  assert.match(xml, /<media_volume>0.25<\/media_volume>/);
  assert.match(xml, /<stop_receiver>0<\/stop_receiver>/);
  assert.doesNotMatch(xml, /max_volume|http_length/);
});

test('renderConfig rejects values the engines cannot use', () => {
  assert.throws(() => renderConfig('upnp', { codec: 'opus' }), /invalid codec/);
  assert.throws(() => renderConfig('cast', { codec: 'pcm' }), /pcm is UPnP only/);
  assert.throws(() => renderConfig('upnp', { latency: '500' }), /invalid latency/);
  assert.throws(() => renderConfig('upnp', { latency: '10001:0' }), /invalid latency/);
  assert.throws(() => renderConfig('upnp', { maxVolume: 0 }), /invalid maxVolume/);
  assert.throws(() => renderConfig('cast', { mediaVolume: 1.5 }), /invalid mediaVolume/);
  assert.throws(() => renderConfig('upnp', { logLevel: 'trace' }), /invalid logLevel/);
  assert.throws(() => renderConfig('bogus'), /unknown engine/);
});

test('planLayout lists both engines and both configs exactly once', () => {
  const layout = planLayout();
  assert.equal(new Set(layout).size, layout.length);
  for (const name of Object.values(ENGINE_FILES)) assert.ok(layout.includes(`bin/${name}`));
  assert.ok(layout.includes('config/airupnp.xml'));
  assert.ok(layout.includes('config/aircast.xml'));
  assert.ok(layout.includes('AirBridge.ps1'));
});

test('sha256File hashes the file contents', () => {
  const dir = mkdtempSync(join(tmpdir(), 'airbridge-test-'));
  try {
    const file = join(dir, 'data.txt');
    writeFileSync(file, 'airbridge\n');
    assert.equal(
      sha256File(file),
      '844354c25550c613691c1cfae3670d35f96e66768ccb47ce5968fd6be3cdbc01',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
