import assert from 'node:assert/strict';
import {
  diagnose,
  audioSettings,
  profilePatch,
} from '../../packages/luci-app-airconnect-manager/frontend/src/lib/signal.js';
import { groupDevices } from '../../packages/luci-app-airconnect-manager/frontend/src/lib/model.js';
import { createRules } from '../../packages/luci-app-airconnect-manager/frontend/src/lib/rules.js';
import {
  createFields,
  previewField,
  fieldValue,
} from '../../packages/luci-app-airconnect-manager/frontend/src/lib/fields.js';
import { createTranslator } from '../../packages/luci-app-airconnect-manager/frontend/src/lib/i18n.js';

const _ = createTranslator('zh');
const upnp = { enabled: true, running: true };
const status = { enabled: true, services: { upnp }, scan: { last_scan: 123 } };
const speaker = {
  engine: 'upnp',
  online: true,
  broadcasting: true,
  control_ms: 0,
  playback_state: false,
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
assert.equal(diagnose(status, speaker, _, false).playback, false);
assert.equal(diagnose(status, { ...speaker, playback_state: true }, _, false).playback, true);
for (const change of [
  { online: false },
  { online: null },
  { playback_observed_at: null },
  { playback_state: null },
]) {
  const result = diagnose(status, { ...speaker, ...change }, _, false);
  assert.equal(result.control, null);
  assert.equal(result.playback, null);
}
for (const control_ms of [-1, 5001, 1.25, '23', undefined]) {
  const result = diagnose(status, { ...speaker, control_ms }, _, false);
  assert.equal(result.control, null);
  assert.equal(result.playback, false);
}
assert.equal(diagnose(status, null, _, false).kind, 'empty');
assert.equal(diagnose(null, null, _, false).kind, 'pending');
assert.equal(diagnose({ services: { cast: upnp } }, null, _, false).engine, 'cast');
const saved = { configured: true, online: false, name: 'Custom' };
const history = { ...saved, last_seen: 123 };
const originalOnly = { ...saved, original_name: 'Kitchen' };
const unknown = { ...saved, online: null };
assert.deepEqual(groupDevices([saved, history, originalOnly, unknown, speaker]), {
  speakers: [speaker, history, originalOnly],
  profiles: [saved, unknown],
});

const unavailable = groupDevices(
  [
    history,
    saved,
    { ...speaker, udn: 'current', address: '192.0.2.20', control_url: 'http://192.0.2.20/control' },
  ],
  false,
);
assert.equal(unavailable.speakers[0].udn, 'current');
assert.equal(unavailable.profiles.length, 1);
assert.equal(unavailable.speakers[0].last_address, '192.0.2.20');
for (const key of [
  'online',
  'broadcasting',
  'control_ms',
  'control_url',
  'address',
  'playback_state',
  'playback_observed_at',
])
  assert.equal(unavailable.speakers[0][key], null);
assert.equal(speaker.online, true);
assert.equal(speaker.control_ms, 0);

const fields = createFields(_);
const rules = createRules(_);
for (const [engine, name, global] of [
  ['upnp', 'max_volume', '30'],
  ['cast', 'media_volume', '0'],
]) {
  const field = fields.device[engine].find((item) => item.name === name);
  const descriptor = previewField(field, saved, { [name]: global }, rules, _);
  assert.equal(descriptor.placeholder, global);
  assert.match(descriptor.description, /继承/);
  assert.equal(fieldValue(descriptor, undefined), undefined);
  assert.equal(fieldValue(descriptor, ''), '');
  assert.equal(fieldValue(descriptor, '1'), '1');
  for (const value of ['', null, 'invalid', undefined])
    assert.equal(previewField(field, saved, { [name]: value }, rules, _).placeholder, '未提供');
}
const nameField = fields.device.upnp.find((item) => item.name === 'name');
assert.equal(previewField(nameField, saved, {}, rules, _).placeholder, '未提供');
assert.equal(previewField(nameField, originalOnly, {}, rules, _).placeholder, 'Kitchen');
assert.equal(fieldValue(nameField, undefined), undefined);
assert.equal(_('AirBridge'), 'AirBridge');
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
