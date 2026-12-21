import { useMemo, useState } from 'react';
import { ChevronRight, Compass, Search, Speaker, X } from 'lucide-react';

import { deviceKey } from '../lib/model.js';
import { Button } from './ui/button.jsx';

/**
 * The device list.
 *
 * It is the page's navigation, so it shares the surface colour with the rest
 * of the workspace and is separated by a rule rather than by a different
 * palette. A dark rail next to a light page read as a second application; a
 * rule plus a tint is enough to say "this is a different column".
 */
export function DeviceRail({
  speakers,
  profiles,
  selectedKey,
  onSelect,
  onScan,
  scanState,
  presentation,
  t,
}) {
  const _ =
    typeof t === 'function'
      ? t
      : function (s) {
          return s;
        };
  const [query, setQuery] = useState('');

  const [expanded, setExpanded] = useState(false);
  const { visible, saved } = useMemo(() => {
    const term = query.trim().toLowerCase();
    const matches = (device) =>
      !term ||
      [
        device.name,
        device.original_name,
        device.model,
        device.udn,
        device.address,
        device.last_address,
        device.mac,
      ].some((value) => value && String(value).toLowerCase().includes(term));
    return { visible: speakers.filter(matches), saved: profiles.filter(matches) };
  }, [speakers, profiles, query]);

  function row(device, profile) {
    const key = deviceKey(device.engine, device.udn);
    const selected = key === selectedKey;
    const title =
      device.name || device.original_name || (profile ? _('Saved configuration') : device.udn);
    const detail = profile
      ? device.udn
      : device.address ||
        device.last_address ||
        device.mac ||
        presentation.engineLabel(device.engine);
    return (
      <button
        key={key}
        type="button"
        className={'ac-device-row' + (selected ? ' is-selected' : '')}
        aria-current={selected ? 'page' : undefined}
        onClick={() => onSelect({ key, profile })}
      >
        <span className="ac-device-avatar">
          <Speaker />
        </span>
        <span className="ac-device-row-copy">
          <strong title={title}>{title}</strong>
          <span title={detail}>{detail}</span>
        </span>
        <span className="ac-device-row-state">
          <span
            className={
              'ac-dot ac-dot-' +
              (device.online === true
                ? 'positive'
                : device.online === false
                  ? 'neutral'
                  : 'unknown')
            }
          />
          <small>
            {profile
              ? _('Undiscovered')
              : device.online === false
                ? _('Offline')
                : device.online
                  ? _('Discovered')
                  : _('Unknown')}
          </small>
        </span>
        <ChevronRight className="ac-row-chevron" />
      </button>
    );
  }

  const running = scanState.running || scanState.disabled;
  const checkLabel = scanState.running ? _('Checking broadcast') : _('Check AirPlay broadcast');

  return (
    <aside className="ac-rail">
      <div className="ac-rail-top">
        <div className="ac-rail-heading">
          <h2>{_('Speakers')}</h2>
          <span className="ac-rail-count">{speakers.length}</span>
        </div>
        <label className="ac-search-field">
          <Search />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={_('Search speakers')}
            aria-label={_('Search speakers')}
          />
          {query ? (
            <Button
              variant="ghost"
              size="icon"
              type="button"
              className="ac-search-clear"
              onClick={() => setQuery('')}
              title={_('Clear search')}
              aria-label={_('Clear search')}
            >
              <X />
            </Button>
          ) : null}
        </label>
        <Button
          className="ac-scan-button"
          variant="outline"
          size="sm"
          type="button"
          disabled={scanState.locked || scanState.disabled || scanState.running}
          onClick={onScan}
        >
          <Compass />
          {scanState.broadcastOnly
            ? checkLabel
            : scanState.running
              ? _('Scanning speakers')
              : _('Scan for speakers')}
        </Button>
      </div>

      <nav className="ac-device-list" aria-label={_('Speakers')}>
        {visible.map((device) => row(device, false))}
        {saved.length > 0 && (
          <>
            <button
              className="ac-profiles-toggle"
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <ChevronRight aria-hidden="true" />
              <span>{_('Undiscovered configured devices')}</span>
              <span>{saved.length}</span>
            </button>
            {expanded && saved.map((device) => row(device, true))}
          </>
        )}
        {!visible.length && !saved.length ? (
          <div className="ac-rail-empty">
            <Search />
            <p>{query ? _('No speaker matches this search.') : _('No speakers discovered yet.')}</p>
          </div>
        ) : null}
      </nav>

      <div className="ac-rail-bottom">
        <span className={'ac-dot ' + (running ? 'ac-dot-neutral' : 'ac-dot-positive')} />
        <span>
          {scanState.unavailable
            ? _('Unknown')
            : scanState.broadcastOnly
              ? checkLabel
              : scanState.running
                ? _('Scanning speakers')
                : scanState.disabled
                  ? _('Enable UPnP to scan')
                  : _('Discovery is available')}
        </span>
      </div>
    </aside>
  );
}
