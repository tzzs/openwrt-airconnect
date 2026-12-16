import { createRules } from './rules.js';

const rules = createRules();

export function audioSettings(main, values) {
  const latency = values?.latency || main?.latency || '1000:2000';
  const [rtp, http] =
    rules.latency(latency) === true ? latency.split(':').map(Number) : [null, null];
  return {
    rtp,
    http,
    codec: values?.codec || main?.codec || 'flac',
    flush: (values?.flush || main?.flush || '1') === '1',
  };
}

// Each choice updates only these three draft fields. Saving still goes through LuCI.
export function profilePatch(key) {
  if (key === 'fast') return { latency: '500:0', codec: 'flac:0/1152', flush: '1' };
  if (key === 'stable') return { latency: '1000:2000', codec: 'flac', flush: '1' };
  if (key === 'inherit') return { latency: '', codec: '', flush: '' };
  throw new Error('Unsupported profile');
}

export function diagnose(status, device, _, disabled) {
  const service = status?.services?.[device.engine];
  const scan = status?.scan;
  const measured =
    device.engine === 'upnp' &&
    !scan?.error &&
    device.online &&
    device.playback_observed_at &&
    Number.isInteger(device.control_ms) &&
    device.control_ms >= 0;
  const control = measured ? device.control_ms + ' ms' : null;
  function result(kind, hint) {
    return { kind, hint, control };
  }
  if (disabled || status?.enabled === false || service?.enabled === false)
    return result(
      'disabled',
      _('Check the bridge, engine and speaker switches, then save and apply.'),
    );
  if (service?.running === false)
    return result('stopped', _('Start the engine in Service status, then run diagnostics again.'));
  if (service?.running !== true)
    return result('pending', _('Refresh status to check whether the bridge is running.'));
  if (device.engine === 'upnp') {
    if (scan?.error)
      return result('failed', _('Discovery failed. Check the LAN interface in Global settings.'));
    if (!scan?.last_scan)
      return result(
        'pending',
        _('Run diagnostics to check discovery and AirPlay on this interface.'),
      );
    if (!device.online)
      return result(
        'missing',
        _(
          'No DLNA reply. Check speaker power, Wi-Fi and client isolation. Scan again after reconnecting.',
        ),
      );
  }
  if (device.broadcasting === true)
    return result(
      'advertised',
      _(
        'The router advertised this receiver. If it is missing on iPhone, check Wi-Fi isolation and multicast forwarding.',
      ),
    );
  return result(
    'unconfirmed',
    _(
      'AirPlay was not confirmed. Run diagnostics again to request a fresh announcement. Check the service log if it persists.',
    ),
  );
}
