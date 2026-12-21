// SPDX-License-Identifier: MIT
// Exercise the production bundle with LuCI-style anonymous section remapping.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { JSDOM } from 'jsdom';

const bundle = readFileSync(
  new URL(
    '../../packages/luci-app-airconnect-manager/htdocs/luci-static/resources/airbridge/app.js',
    import.meta.url,
  ),
  'utf8',
);

async function until(check) {
  for (let n = 0; n < 160; n++) {
    const value = check();
    if (value) return value;
    await delay(15);
  }
  assert.fail('UI did not reach expected state: ' + check);
}

test('LuCI saves a stable snapshot, rebinds anonymous sections and requests checked apply', async (t) => {
  const dom = new JSDOM('<div class="ac-root"><div id="app"></div></div>', {
    url: 'https://router.invalid/admin/services/airbridge/settings',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window,
    doc = w.document;
  w.localStorage.setItem('airconnect.lang', 'en');
  const db = {
    main: { enabled: '1', airupnp: '1', aircast: '0', interface: 'br-lan', codec: 'flac' },
  };
  const saved = [],
    validated = [],
    applied = [],
    errors = [];
  let poll,
    fail = false,
    scanError = true,
    hold = false,
    resume;
  const uci = {
    async load() {},
    get(pkg, sid, key) {
      return db[sid]?.[key] ?? null;
    },
    sections(pkg, type, callback) {
      for (const sid of Object.keys(db)) if (sid !== 'main') callback({ '.name': sid, ...db[sid] });
    },
    add() {
      db.new123 = {};
      return 'new123';
    },
    set(pkg, sid, key, value) {
      assert.ok(db[sid], 'stale section ' + sid);
      db[sid][key] = value;
    },
    async save() {
      if (db.new123) {
        db.cfg456 = db.new123;
        delete db.new123;
      }
      saved.push(structuredClone(db));
    },
  };
  const rpc = {
    declare:
      ({ method }) =>
      async (config) => {
        if (method === 'status') {
          if (fail) throw Error('OFFLINE_TEST');
          return {
            enabled: true,
            services: { upnp: { enabled: true, running: true, broadcasting: true } },
            scan: { error: scanError ? 'SCAN_TEST' : null, last_scan: 1700000000 },
            devices: [
              {
                engine: 'upnp',
                udn: 'uuid:one',
                original_name: 'Kitchen',
                online: !scanError,
                last_seen: 1700000000,
                control_ms: scanError ? null : 23,
                playback_state: scanError ? null : true,
                playback_observed_at: scanError ? null : 1700000000,
              },
            ],
          };
        }
        if (method === 'dump') return { interface: [] };
        if (method === 'validate') {
          validated.push(structuredClone(config));
          if (hold)
            await new Promise((resolve) => {
              resume = resolve;
            });
          return { ok: config.devices.length <= 1 };
        }
        throw Error('unexpected method ' + method);
      },
  };
  const ui = {
    changes: {
      init() {},
      apply(flag) {
        applied.push(flag);
      },
    },
    addNotification(title, node) {
      errors.push(node.textContent);
    },
  };
  w.eval(bundle);
  const root = w.AirBridgeApp.mount(doc.querySelector('#app'), {
    uci,
    rpc,
    ui,
    poll: {
      add(fn) {
        poll = fn;
      },
      remove() {},
    },
    translate: (x) => x,
  });
  t.after(() => {
    root.unmount();
    w.close();
  });
  const button = (label) =>
    [...doc.querySelectorAll('button')].find((b) => b.textContent.trim() === label && !b.disabled);
  const click = async (label) => (await until(() => button(label))).click();
  await click('Back to devices');
  await until(() => doc.body.textContent.includes('SCAN_TEST'));
  assert.equal(w.location.pathname, '/admin/services/airbridge');
  assert.match(doc.querySelector('.ac-device-hero').textContent, /Offline/);
  assert.match(doc.querySelector('.ac-measure').textContent, /Unknown/);
  assert.doesNotMatch(doc.querySelector('.ac-measure').textContent, /Playing|23 ms/);
  scanError = false;
  doc.querySelector('[aria-label="Refresh status"]').click();
  await until(() => doc.querySelector('.ac-measure').textContent.includes('23 ms'));
  assert.doesNotMatch(doc.body.textContent, /SCAN_TEST/);
  assert.match(doc.body.textContent, /Using the original speaker name/);
  assert.match(doc.querySelector('.ac-measure').textContent, /End-to-end audio delayNot measured/);
  assert.match(doc.body.textContent, /Last device playback observation.*Playing/);
  await click('Set up this speaker');
  await until(() => doc.querySelector('#device-enabled-new123'));
  for (const [field, placeholder] of [
    ['name', 'Kitchen'],
    ['max_volume', 'Not provided'],
  ]) {
    const input = doc.querySelector('#ac-device-new123-' + field);
    assert.equal(input.placeholder, placeholder);
    assert.equal(input.value, '');
    assert.ok(
      doc.getElementById(input.getAttribute('aria-describedby')).textContent.includes(placeholder),
    );
  }
  await click('Low latency');
  await until(() => doc.querySelector('.ac-buffers').textContent.includes('FLAC:0/1152'));
  await click('Save');
  await until(() => doc.querySelector('#device-enabled-cfg456'));
  for (const field of ['name', 'max_volume']) {
    assert.ok(!(field in saved[0].cfg456));
    assert.ok(!(field in validated[0].devices[0]));
  }
  // Clear edits after the temporary UCI section has been renamed. LuCI may
  // unset an empty option, while this UCI double keeps the empty string.
  for (const [key, value] of [
    ['name', 'Override'],
    ['max_volume', '30'],
  ]) {
    const input = doc.querySelector('#ac-device-cfg456-' + key);
    const change = (next) => {
      Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(input, next);
      input.dispatchEvent(new w.Event('input', { bubbles: true }));
    };
    change(value);
    await until(() => db.cfg456[key] === value);
    change('');
    await until(() => (db.cfg456[key] ?? '') === '');
  }
  await click('Save and apply');
  await until(() => applied.length);
  assert.deepEqual(applied, [true]);
  for (const { devices } of validated) {
    assert.equal(devices[0].name ?? '', '');
    assert.equal(devices[0].max_volume ?? '', '');
    assert.equal(devices[0].latency, '500:0');
    assert.equal(devices[0].codec, 'flac:0/1152');
    assert.equal(devices[0].flush, '1');
  }
  assert.deepEqual(
    validated.map((c) => c.devices.map((d) => d.section)),
    [['new123'], ['cfg456']],
  );
  for (const snapshot of saved) {
    assert.equal(snapshot.cfg456.name ?? '', '');
    assert.equal(snapshot.cfg456.max_volume ?? '', '');
  }
  assert.deepEqual(errors, []);
  await click('Global settings');
  hold = true;
  await click('Save');
  await until(() => resume);
  const toggle = doc.querySelector('#ac-main-airupnp');
  assert.ok(toggle.disabled);
  toggle.click();
  resume();
  await until(() => saved.length === 3);
  assert.equal(saved[2].main.airupnp, validated[2].main.airupnp);
  assert.equal(saved[2].main.airupnp, '1');
  await click('Back to devices');
  const clock = w.Date.now;
  fail = true;
  poll();
  await until(() => doc.body.textContent.includes('OFFLINE_TEST'));
  assert.match(doc.body.textContent, /Last update/);
  assert.doesNotMatch(doc.body.textContent, /Service running/);
  assert.equal(doc.querySelectorAll('.ac-path .ac-stage.is-good').length, 0);
  assert.doesNotMatch(doc.body.textContent, /Last device playback observation.*Playing/);
  assert.doesNotMatch(doc.body.textContent, /23 ms/);
  assert.ok(!button('Scan for speakers'));
  fail = false;
  w.Date.now = () => clock() + 12000;
  poll();
  await until(() => !doc.body.textContent.includes('OFFLINE_TEST'));
  assert.ok(doc.querySelector('.ac-path .ac-stage.is-good'));
  assert.match(doc.body.textContent, /Last device playback observation.*Playing/);
});

function mountPreview(t) {
  const preview = (name) => readFileSync(new URL('../../dev/' + name, import.meta.url), 'utf8');
  const dom = new JSDOM(preview('index.html'), {
    url: 'https://preview.invalid/dev/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window,
    doc = w.document;
  t.after(() => {
    w.airconnectDemo?.view.unmount();
    w.close();
  });
  w.structuredClone = structuredClone;
  w.localStorage.setItem('airconnect.lang', 'en');
  const base = '/packages/luci-app-airconnect-manager/htdocs/luci-static/resources/airbridge/app';
  assert.equal(doc.querySelector('link[rel=stylesheet]').getAttribute('href'), base + '.css');
  assert.deepEqual(
    [...doc.scripts].map((s) => s.getAttribute('src')),
    [base + '.js', 'luci-preview.js'],
  );
  w.eval(bundle);
  w.eval(preview('luci-preview.js'));
  return { doc, w };
}

test('saved profiles require an explicit selection and diagnostics work without a speaker', async (t) => {
  const { doc, w } = mountPreview(t);
  const { status, calls, data } = w.airconnectDemo;
  // One profile in RPC and one only in local UCI. Neither has ever replied.
  status.devices = [
    {
      engine: 'upnp',
      udn: data.example.udn,
      online: false,
      configured: true,
      name: 'Kitchen override',
    },
  ];
  const toggle = await until(() => doc.querySelector('.ac-profiles-toggle'));
  assert.equal(doc.querySelector('.ac-brand-lockup strong').textContent, 'AirBridge');
  assert.equal(doc.querySelector('.ac-rail-count').textContent, '0');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(doc.querySelector('.ac-device-row, .ac-device-hero, .ac-editor-stack'), null);
  assert.match(doc.querySelector('.ac-path').textContent, /No speaker selected/);
  assert.match(doc.querySelector('.ac-path').textContent, /Engine AirPlay broadcast/);
  const run = doc.querySelector('.ac-signal button');
  assert.equal(run.disabled, false);
  run.click();
  await until(() => calls.scan === 1);
  toggle.click();
  await until(() => doc.querySelectorAll('.ac-device-row').length === 2);
  assert.equal(doc.querySelector('.ac-editor-stack'), null);
  doc.querySelector('.ac-device-row').click();
  const input = await until(() => doc.querySelector('#ac-device-example-name'));
  assert.equal(input.placeholder, 'Not provided');
  assert.equal(input.value, '');
  assert.match(doc.querySelector('.ac-device-hero').textContent, /AirPlay name configured/);
  assert.match(doc.querySelector('.ac-path').textContent, /Not currently discovered/);
  assert.equal(doc.querySelector('.ac-stage.is-good:first-child'), null);
  assert.equal(calls.validate, 0);
});

test('development preview mounts the built frontend and applies only to the mock backend', async (t) => {
  const { doc, w } = mountPreview(t);
  await until(() => doc.body.textContent.includes('Example living room speaker'));
  const input = doc.querySelector('#ac-device-example-max_volume');
  assert.equal(input.placeholder, '100');
  const edit = (value) => {
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  edit('22');
  await until(() => w.airconnectDemo.data.example.max_volume === '22');
  edit('');
  await until(() => !('max_volume' in w.airconnectDemo.data.example));
  (
    await until(() =>
      [...doc.querySelectorAll('button')].find(
        (b) => b.textContent.trim() === 'Save and apply' && !b.disabled,
      ),
    )
  ).click();
  await until(() => doc.querySelector('#notices').textContent.includes('Demo apply confirmed'));
  assert.equal(w.airconnectDemo.calls.validate, 1);
  w.airconnectDemo.status.services.upnp.enabled = false;
  w.airconnectDemo.status.services.upnp.running = false;
  const refresh = doc.querySelector('[aria-label="Refresh status"]');
  await until(() => !refresh.disabled);
  assert.equal(doc.querySelector('.ac-scan-button').disabled, false);
  refresh.click();
  await until(() =>
    doc.querySelector('.ac-scan-button').textContent.includes('Check AirPlay broadcast'),
  );
  doc.querySelector('.ac-scan-button').click();
  await until(() =>
    doc.querySelector('.ac-scan-button').textContent.includes('Checking broadcast'),
  );
  assert.equal(w.airconnectDemo.calls.scan, 1);
});
