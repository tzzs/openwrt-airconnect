import { AudioLines, Radio, Router, ScanLine, Speaker } from 'lucide-react';
import { audioSettings, diagnose, profilePatch } from '../lib/signal.js';
import { Button } from './ui/button.jsx';

function Stage({ icon: Icon, label, value, state, detail }) {
  return (
    <li className={'ac-stage ' + (state === true ? 'is-good' : state === false ? 'is-bad' : '')}>
      <span>
        <Icon aria-hidden="true" />
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
        {detail && <small>{detail}</small>}
      </div>
    </li>
  );
}

export function Signal({ status, device, scan, disabled, busy, onScan, presentation, t: _ }) {
  const diagnostic = diagnose(status, device, _, disabled);
  const service = status?.services?.[diagnostic.engine];
  const upnp = diagnostic.engine === 'upnp';
  const seen = device?.online;
  const broadcast = device ? device.broadcasting : service?.broadcasting;
  const observed = diagnostic.playback !== null;
  const lastSeen = device?.last_seen && presentation.time(device.last_seen);
  return (
    <section className="ac-signal ac-panel" aria-labelledby="ac-diagnostics">
      <div className="ac-panel-heading">
        <h2 id="ac-diagnostics">{_('Connection diagnostics')}</h2>
        <div className="ac-diagnostic-actions">
          <span>
            {status?.interface || _('Unknown')}
            {' · '}
            {scan.unavailable
              ? _('Unknown')
              : scan.broadcastOnly
                ? presentation.engineLabel('cast')
                : presentation.scanStatus(scan).text}
          </span>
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
        </div>
      </div>
      <ol className="ac-path">
        <Stage
          icon={Speaker}
          label={upnp ? _('DLNA speaker') : _('Chromecast')}
          state={seen}
          value={!device ? _('No speaker selected') : presentation.onlineLabel(seen)}
          detail={lastSeen ? _('Last discovered') + ' · ' + lastSeen : null}
        />
        <Stage
          icon={Router}
          label="AirBridge"
          state={service?.running}
          value={presentation.serviceLabel(service)}
          detail={presentation.engineLabel(diagnostic.engine)}
        />
        <Stage
          icon={Radio}
          label={device ? 'AirPlay' : _('Engine AirPlay broadcast')}
          state={broadcast}
          value={presentation.broadcastStatus(broadcast)}
          detail={
            status?.broadcast?.observed_at && !status.broadcast.error
              ? _('Last broadcast check') + ' · ' + presentation.time(status.broadcast.observed_at)
              : null
          }
        />
      </ol>
      <p role="status" className="ac-advice">
        {scan.running ? _('Discovery is in progress.') : diagnostic.hint}
      </p>
      {device && upnp && (
        <dl className="ac-measure">
          <div>
            <dt>{_('Last device playback observation')}</dt>
            <dd>
              {observed ? (diagnostic.playback ? _('Playing') : _('Not playing')) : _('Unknown')}
            </dd>
            {observed && <small>{presentation.time(device.playback_observed_at)}</small>}
          </div>
          <div>
            <dt>{_('Control request round trip')}</dt>
            <dd>{diagnostic.control ?? _('Not measured')}</dd>
            <small>{_('Reading playback state, including router processing.')}</small>
          </div>
          <div>
            <dt>{_('End-to-end audio delay')}</dt>
            <dd>{_('Not measured')}</dd>
            <small>{_('Start and pause require a separate acoustic test.')}</small>
          </div>
        </dl>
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
        <h2>{_('Configured playback buffer')}</h2>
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
          <dd>{format(audio.rtp)}</dd>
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
