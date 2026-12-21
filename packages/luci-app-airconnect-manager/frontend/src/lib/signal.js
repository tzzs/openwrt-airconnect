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
  const engine =
    device?.engine ||
    (!status?.services?.upnp?.enabled && status?.services?.cast?.enabled ? 'cast' : 'upnp');
  const service = status?.services?.[engine];
  const scan = status?.scan;
  // state.uc expires the sample on the router's clock. A browser with an
  // inaccurate wall clock must not turn a missing sample into a measurement.
  const observed =
    engine === 'upnp' &&
    !scan?.error &&
    scan?.last_scan > 0 &&
    device?.online === true &&
    device.playback_observed_at > 0 &&
    typeof device.playback_state === 'boolean';
  const control =
    observed &&
    Number.isInteger(device.control_ms) &&
    device.control_ms >= 0 &&
    device.control_ms <= 5000
      ? device.control_ms + ' ms'
      : null;
  const playback = observed ? device.playback_state : null;
  function result(kind, hint) {
    return { kind, hint, control, playback, engine };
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
  if (engine === 'upnp') {
    if (scan?.error)
      return result('failed', _('Discovery failed. Check the LAN interface in Global settings.'));
    if (!scan?.last_scan)
      return result(
        'pending',
        _('Run diagnostics to check discovery and AirPlay on this interface.'),
      );
    if (device?.online === false)
      return result('missing', _('No recent DLNA reply. Check power and Wi-Fi, then scan again.'));
    if (device && device.online !== true)
      return result(
        'pending',
        _('Run diagnostics to check discovery and AirPlay on this interface.'),
      );
  }
  if (!device)
    return result(
      'empty',
      engine === 'cast'
        ? _('Check the Cast engine’s AirPlay broadcast. Speaker discovery runs separately.')
        : _('No recent DLNA reply. Check power and Wi-Fi, then scan again.'),
    );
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
      'AirPlay was not confirmed. Run diagnostics again to recheck the broadcast. Check the service log if it persists.',
    ),
  );
}
