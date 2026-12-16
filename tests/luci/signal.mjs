import assert from 'node:assert/strict';
import {
  diagnose,
  audioSettings,
  profilePatch,
} from '../../packages/luci-app-airconnect-manager/frontend/src/lib/signal.js';
import { createFields } from '../../packages/luci-app-airconnect-manager/frontend/src/lib/fields.js';
import { createTranslator } from '../../packages/luci-app-airconnect-manager/frontend/src/lib/i18n.js';

const _ = createTranslator('zh');
const upnp = { enabled: true, running: true };
const status = { enabled: true, services: { upnp }, scan: { last_scan: 123 } };
const speaker = {
  engine: 'upnp',
  online: true,
  broadcasting: true,
  control_ms: 0,
  playback_observed_at: 123,
};
assert.equal(diagnose(status, speaker, _, false).control, '0 ms');
assert.equal(diagnose(status, { ...speaker, online: false }, _, false).control, null);
assert.equal(diagnose(status, { ...speaker, engine: 'cast' }, _, false).control, null);
assert.equal(diagnose(status, { ...speaker, broadcasting: null }, _, false).kind, 'unconfirmed');
assert.equal(diagnose(status, { ...speaker, online: false }, _, false).kind, 'missing');
assert.equal(diagnose({ ...status, scan: {} }, speaker, _, false).kind, 'pending');
assert.equal(diagnose({ ...status, scan: { error: 'failed' } }, speaker, _, false).kind, 'failed');
assert.equal(diagnose({ ...status, enabled: false }, speaker, _, false).kind, 'disabled');
assert.equal(diagnose(status, speaker, _, true).kind, 'disabled');
assert.equal(diagnose(status, speaker, _, false).kind, 'advertised');
const defaults = { latency: '1000:2000', codec: 'flac', flush: '0', max_volume: '30' };
const draft = profilePatch('fast');
assert.deepEqual(draft, { latency: '500:0', codec: 'flac:0/1152', flush: '1' });
assert.deepEqual(audioSettings(defaults, draft), {
  rtp: 500,
  http: 0,
  codec: 'flac:0/1152',
  flush: true,
});
assert.equal(audioSettings(defaults, profilePatch('inherit')).http, 2000);
assert.equal(audioSettings(defaults, { latency: '0:0' }).rtp, 0);
assert.equal(audioSettings(defaults, { latency: 'xxx' }).rtp, null);
assert.equal(createFields(_).main.find((f) => f.name === 'refresh_mdns').defaultValue, '0');
assert.ok(
  createFields(_)
    .device.upnp.find((f) => f.name === 'codec')
    .options.some((o) => o.value === draft.codec),
);
assert.equal(diagnose(null, speaker, _, false).kind, 'pending');
assert.equal(
  diagnose({ services: { upnp: { running: false } } }, speaker, _, false).kind,
  'stopped',
);
assert.equal(diagnose({ ...status, scan: { error: 'timeout' } }, speaker, _, false).control, null);
assert.equal(audioSettings(defaults, profilePatch('stable')).rtp, 1000);
assert.throws(() => profilePatch('invalid'));
