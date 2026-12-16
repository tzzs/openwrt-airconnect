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
            scan: { error: 'SCAN_TEST' },
            devices: [
              {
                engine: 'upnp',
                udn: 'uuid:one',
                original_name: 'Kitchen',
                online: true,
                control_ms: 23,
                playback_state: true,
                playback_observed_at: 1700000000,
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
  await until(() => button('Set up this speaker'));
  assert.match(doc.body.textContent, /Using the original speaker name/);
  assert.match(doc.body.textContent, /Last device playback observation.*Playing/);
  await click('Set up this speaker');
  await until(() => doc.querySelector('#device-enabled-new123'));
  await click('Low latency');
  await until(() => doc.querySelector('.ac-buffers').textContent.includes('FLAC:0/1152'));
  await click('Save');
  await until(() => doc.querySelector('#device-enabled-cfg456'));
  await click('Save and apply');
  await until(() => applied.length);
  assert.deepEqual(applied, [true]);
  for (const { devices } of validated) {
    assert.equal(devices[0].latency, '500:0');
    assert.equal(devices[0].codec, 'flac:0/1152');
    assert.equal(devices[0].flush, '1');
  }
  assert.deepEqual(
    validated.map((c) => c.devices.map((d) => d.section)),
    [['new123'], ['cfg456']],
  );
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

test('development preview mounts the built frontend and applies only to the mock backend', async (t) => {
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
  await until(() => doc.body.textContent.includes('Example living room speaker'));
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
