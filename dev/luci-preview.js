/* Development-only adapters. This executes the production view unchanged. */
'use strict';
(function () {
  var count = 0;
  var data = {
    main: {
      '.name': 'main',
      '.type': 'main',
      enabled: '1',
      interface: 'br-lan',
      airupnp: '1',
      refresh_mdns: '0',
      aircast: '1',
      codec: 'flac',
      latency: '1000:2000',
      max_volume: '100',
      media_volume: '0.5',
      log_level: 'warn',
      metadata: '1',
      artwork: '',
      flush: '1',
      drift: '0',
      http_length: '-1',
      upnp_max: '1',
      stop_receiver: '0',
    },
    example: {
      '.name': 'example',
      '.type': 'device',
      engine: 'upnp',
      udn: 'uuid:example-speaker-001',
      enabled: '1',
      name: '',
    },
    example_cast: {
      '.name': 'example_cast',
      '.type': 'device',
      engine: 'cast',
      udn: 'uuid:example-cast-002',
      enabled: '1',
      name: '',
    },
  };

  // The four states are separate in the mock exactly as they are in the backend, so
  // the page can be inspected in every combination without a router. The default is
  // a completed observation in which the UPnP speaker is advertised and the
  // Chromecast one is not; ?broadcast=unknown and ?broadcast=failed switch to the
  // two ways the state can be unmeasured.
  var observedAt = Math.floor(Date.now() / 1000);
  var broadcastMode = 'measured';
  var status = {
    enabled: true,
    interface: 'br-lan',
    version: 'development',
    services: {
      upnp: { enabled: true, running: true, broadcasting: true },
      cast: { enabled: true, running: true, broadcasting: false },
    },
    scan: { running: false, last_scan: observedAt },
    broadcast: { observed_at: observedAt, error: null },
    playback: { known: false, reason: 'no documented engine status API' },
    conflicts: [],
    devices: [
      {
        engine: 'upnp',
        udn: 'uuid:example-speaker-001',
        original_name: 'Example living room speaker',
        name: null,
        model: 'Demo speaker',
        manufacturer: 'Example manufacturer',
        address: '192.0.2.20',
        mac: '02:11:22:33:44:55',
        control_ms: 13,
        playback_state: false,
        playback_observed_at: observedAt,
        last_seen: observedAt,
        online: true,
        configured: true,
        broadcasting: true,
      },
      {
        engine: 'cast',
        udn: 'uuid:example-cast-002',
        original_name: 'Example study speaker',
        name: null,
        model: null,
        manufacturer: null,
        address: '192.0.2.21',
        last_seen: null,
        online: false,
        configured: true,
        broadcasting: false,
      },
    ],
  };
  var query = new URLSearchParams(location.search);
  if (query.has('empty')) {
    data = { main: data.main };
    status.devices = [];
  }
  if (query.has('conflict')) status.conflicts = ['Example legacy AirConnect process is active.'];
  if (query.has('broadcast')) {
    broadcastMode = query.get('broadcast');
    if (broadcastMode === 'unknown') {
      // No completed observation at all: every broadcast value must be null.
      status.broadcast = { observed_at: null, error: null };
      status.services.upnp.broadcasting = null;
      status.services.cast.broadcasting = null;
      status.devices.forEach(function (d) {
        d.broadcasting = null;
      });
    } else if (broadcastMode === 'failed') {
      // The observation ran and could not be parsed: unknown, with a reason.
      status.broadcast = { observed_at: observedAt, error: 'no reply' };
      status.services.upnp.broadcasting = null;
      status.services.cast.broadcasting = null;
      status.devices.forEach(function (d) {
        d.broadcasting = null;
      });
    } else if (broadcastMode === 'none') {
      // A completed scan that found nothing: false everywhere, which is a real
      // measurement and must render differently from unknown.
      status.services.upnp.broadcasting = false;
      status.services.cast.broadcasting = false;
      status.devices.forEach(function (d) {
        d.broadcasting = false;
      });
    }
  }
  var uci = {
    load: function () {
      return Promise.resolve();
    },
    get: function (c, s, k) {
      return data[s] && (k ? data[s][k] : data[s]);
    },
    set: function (c, s, k, v) {
      data[s][k] = v;
    },
    unset: function (c, s, k) {
      delete data[s][k];
    },
    remove: function (c, s) {
      delete data[s];
    },
    add: function (c, type) {
      var id = 'demo' + ++count;
      data[id] = { '.name': id, '.type': type };
      return id;
    },
    sections: function (c, type, fn) {
      var sections = Object.values(data).filter(function (s) {
        return s['.type'] === type;
      });
      if (fn) sections.forEach(fn);
      return sections;
    },
    save: function () {
      return Promise.resolve();
    },
  };
  var calls = { dump: 0, status: 0, scan: 0, logs: 0, validate: 0, action: 0 };
  var rpc = {
    declare: function (spec) {
      return function (value) {
        calls[spec.method]++;
        return new Promise(function (resolve, reject) {
          setTimeout(function () {
            if (query.has('error') && spec.method === 'status')
              return reject(new Error('Demo RPC connection unavailable.'));
            switch (spec.method) {
              case 'dump':
                return resolve({ interface: [] });
              case 'status':
                return resolve(structuredClone(status));
              case 'scan':
                status.scan.running = true;
                setTimeout(function () {
                  status.scan.running = false;
                  status.scan.last_scan = Math.floor(Date.now() / 1000);
                }, 1800);
                return resolve({ ok: true, running: true });
              case 'logs':
                return resolve({
                  lines: ['[demo] manager started', '[demo] UPnP discovery completed'],
                  truncated: false,
                });
              case 'validate':
                return resolve(
                  query.has('invalid')
                    ? { ok: false, errors: ['Demo backend rejected configuration.'] }
                    : { ok: true, errors: [] },
                );
              case 'action':
                Object.values(status.services).forEach(function (s) {
                  s.running = s.enabled && value !== 'stop';
                });
                return resolve({ ok: true });
            }
          }, 120);
        });
      };
    },
  };
  var ui = {
    addNotification: function (title, node) {
      document.getElementById('notices').appendChild(node);
    },
    changes: {
      init: function () {
        return Promise.resolve();
      },
      apply: function () {
        status.interface = data.main.interface;
        status.enabled = data.main.enabled === '1';
        status.services.upnp.enabled = data.main.airupnp === '1';
        status.services.upnp.running = status.enabled && status.services.upnp.enabled;
        status.services.cast.enabled = data.main.aircast === '1';
        status.services.cast.running = status.enabled && status.services.cast.enabled;
        const notice = document.createElement('p');
        notice.textContent = 'Demo apply confirmed. No router settings changed.';
        ui.addNotification(null, notice);
        return Promise.resolve();
      },
    },
  };
  const intervals = new Map();
  const poll = {
    add(fn, seconds) {
      this.remove(fn);
      intervals.set(fn, setInterval(fn, seconds * 1000));
    },
    remove(fn) {
      clearInterval(intervals.get(fn));
      intervals.delete(fn);
    },
  };
  const app = document.getElementById('app');
  if (!window.AirBridgeApp) {
    app.textContent =
      'Missing frontend bundle. Run npm ci and npm run build in packages/luci-app-airconnect-manager/frontend, then reload.';
    return;
  }
  const view = window.AirBridgeApp.mount(app, { uci, rpc, ui, poll, translate: (s) => s });
  window.airconnectDemo = { view, uci, status, calls, data };
})();
