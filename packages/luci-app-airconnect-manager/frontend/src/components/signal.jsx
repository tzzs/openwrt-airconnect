import { AudioLines, Radio, Router, ScanLine, Speaker } from 'lucide-react';
import { audioSettings, diagnose, profilePatch } from '../lib/signal.js';
import { Button } from './ui/button.jsx';

function Stage({ icon: Icon, label, value, state }) {
  return (
    <li className={'ac-stage ' + (state === true ? 'is-good' : state === false ? 'is-bad' : '')}>
      <span>
        <Icon aria-hidden="true" />
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </li>
  );
}

export function Signal({ status, device, scan, disabled, busy, onScan, presentation, t: _ }) {
  const service = status?.services?.[device.engine];
  const upnp = device.engine === 'upnp';
  const diagnostic = diagnose(status, device, _, disabled);
  const seen = upnp && scan.last_scan && !scan.error ? device.online : null;
  return (
    <section className="ac-signal ac-panel">
      <div className="ac-panel-heading">
        <div>
          <h2>{_('Connection diagnostics')}</h2>
          <p>
            {status?.interface || _('Unknown')}
            {' · '}
            {upnp ? presentation.scanStatus(scan).text : presentation.engineLabel(device.engine)}
          </p>
        </div>
        {(upnp || scan.broadcastOnly) && (
          <Button
            size="sm"
            type="button"
            disabled={busy || scan.disabled || scan.running}
            onClick={onScan}
          >
            <ScanLine />
            {scan.broadcastOnly
              ? scan.running
                ? _('Checking broadcast')
                : _('Check AirPlay broadcast')
              : scan.running
                ? _('Scanning speakers')
                : _('Run diagnostics')}
          </Button>
        )}
      </div>
      <ol className="ac-path">
        <Stage
          icon={Speaker}
          label={upnp ? _('DLNA speaker') : _('Chromecast')}
          state={seen}
          value={presentation.onlineLabel(seen)}
        />
        <Stage
          icon={Router}
          label="AirBridge"
          state={service?.running}
          value={presentation.serviceLabel(service)}
        />
        <Stage
          icon={Radio}
          label="AirPlay"
          state={device.broadcasting}
          value={presentation.broadcastStatus(device.broadcasting)}
        />
      </ol>
      <p role="status" className="ac-advice">
        {scan.running ? _('Discovery is in progress.') : diagnostic.hint}
      </p>
      {upnp && (
        <div className="ac-measure">
          <span>
            {_('Control response')} <strong>{diagnostic.control || '—'}</strong>
          </span>
          <span>
            {_(
              'Time to read the speaker state, including router overhead. Audio delay is not measured.',
            )}
          </span>
        </div>
      )}
    </section>
  );
}

export function BufferControls({ main, values, set, busy, t: _ }) {
  const audio = audioSettings(main, values);
  const format = (v) => (v == null ? '—' : v + ' ms');
  const choices = [
    ['fast', _('Low latency')],
    ['stable', _('Compatibility')],
    ['inherit', _('Inherit global setting')],
  ];
  return (
    <section className="ac-panel ac-tuning">
      <div className="ac-panel-heading">
        <h2>{_('Playback buffer')}</h2>
        <AudioLines />
      </div>
      <div className="ac-options" role="group" aria-label={_('Playback buffer')}>
        {choices.map(([key, label]) => {
          const patch = profilePatch(key);
          const active = Object.entries(patch).every(
            ([name, value]) => (values?.[name] || '') === value,
          );
          return (
            <Button
              type="button"
              size="sm"
              key={key}
              variant={active ? 'default' : 'outline'}
              aria-pressed={active}
              disabled={busy}
              onClick={() => Object.entries(patch).forEach(([name, value]) => set(name, value))}
            >
              {label}
            </Button>
          );
        })}
      </div>
      <dl className="ac-buffers">
        <div>
          <dt>{_('RTP buffer')}</dt>
          <dd>{audio.rtp === 0 ? _('Automatic') : format(audio.rtp)}</dd>
        </div>
        <div>
          <dt>{_('HTTP silence')}</dt>
          <dd>{format(audio.http)}</dd>
        </div>
        <div>
          <dt>{_('Audio format')}</dt>
          <dd>{audio.codec.toUpperCase()}</dd>
        </div>
        <div>
          <dt>FLUSH</dt>
          <dd>{audio.flush ? _('On (1)') : _('Off (0)')}</dd>
        </div>
      </dl>
      <p className="ac-advice">
        {_(
          'Low latency removes startup silence and shortens FLAC blocks. Pause depends on the sender and speaker. Use Compatibility if audio drops out.',
        )}
      </p>
    </section>
  );
}
