// Additional pure status checks for per-device playback observations.
import { buildStatus } from '../../packages/airconnect-manager/files/usr/share/airconnect-manager/state.uc';

function assert(value, message) { if (!value) die(message); }
const BOOT_ID = '00000000-0000-0000-0000-000000000001';

function status(playback, age) {
	return buildStatus({
		uciMain: { enabled: '1', interface: 'br-lan', airupnp: '1' },
		serviceState: { upnp: true, cast: false },
		bootId: BOOT_ID,
		devices: [{ engine: 'upnp', udn: 'uuid:demo' }],
		cached: { scanned_at: 1700000000, interface: 'br-lan', boot_id: BOOT_ID, devices: [{
			engine: 'upnp', udn: 'uuid:demo', address: '192.0.2.8', online: true, last_seen: 1700000000,
			control_url: 'http://192.0.2.8:1400/AVTransport/control',
			playback_state: playback.state, playback_observed_at: playback.observed_at
		}] },
		now: 1700000000 + (age ?? 0)
	}).devices[0];
}
let playing = status({ state: true, observed_at: 1700000000 });
assert(playing.playback_state === true && playing.playback_observed_at == 1700000000, 'playing status and timestamp reach device view');
let stopped = status({ state: false, observed_at: 1700000000 });
assert(stopped.playback_state === false, 'stopped status is measured false');
let unknown = status({ state: null, observed_at: null });
assert(unknown.playback_state === null && unknown.playback_observed_at === null, 'failed query remains unknown');
assert(unknown.control_url == 'http://192.0.2.8:1400/AVTransport/control', 'control endpoint is preserved');
let stale = status({ state: true, observed_at: 1700000000 }, 301);
assert(!stale.online && stale.control_url === null && stale.playback_state === null && stale.playback_observed_at === null, 'stale playback and its endpoint are unknown');
print('Playback status shaping: 5 checks passed\n');
