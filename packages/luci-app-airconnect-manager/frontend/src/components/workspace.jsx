import { useMemo, useState } from 'react';
import { Compass, Settings2 } from 'lucide-react';

import { Button } from './ui/button.jsx';
import { DeviceEditor, DeviceHero } from './device.jsx';
import { DeviceRail } from './rail.jsx';
import { Signal } from './signal.jsx';
import { ServiceDrawer } from './service-panel.jsx';

function EmptyWorkspace({ onScan, scanState, t }) {
  const _ =
    typeof t === 'function'
      ? t
      : function (s) {
          return s;
        };
  return (
    <div className="ac-empty-workspace">
      <div className="ac-empty-orbit">
        <span />
        <span />
        <span />
        <Compass />
      </div>
      <h1>{_('Find the speakers on your network')}</h1>
      <p>
        {_(
          'Scan for UPnP and DLNA speakers. Chromecast discovery runs separately in the Cast engine.',
        )}
      </p>
      <Button
        type="button"
        onClick={onScan}
        disabled={scanState.locked || scanState.disabled || scanState.running}
      >
        <Compass />
        {scanState.broadcastOnly
          ? scanState.running
            ? _('Checking broadcast')
            : _('Check AirPlay broadcast')
          : scanState.running
            ? _('Scanning speakers')
            : _('Start discovery')}
      </Button>
      {scanState.disabled && !scanState.running && !scanState.unavailable ? (
        <small>{_('Enable UPnP in Global settings to scan.')}</small>
      ) : null}
    </div>
  );
}

/**
 * The device workspace: the page body of the overview.
 *
 * Two columns now, not three. The service column became a drawer (see
 * service-panel.jsx), which leaves the speaker list and the speaker's own
 * controls the full width of the page - and those are the two things the page
 * exists for.
 */
export function Workspace({
  status,
  presentation,
  devices,
  selectedKey,
  selectedDevice,
  deviceValues,
  mainValues,
  fields,
  rules,
  scanState,
  busy,
  conflicts,
  logs,
  onSelect,
  onDeviceChange,
  onScan,
  onAction,
  onLoadLogs,
  onOpenSettings,
  t,
  inheritLabel,
}) {
  const _ =
    typeof t === 'function'
      ? t
      : function (s) {
          return s;
        };
  const [railOpen, setRailOpen] = useState(false);
  const scanControls = { ...scanState, locked: busy };

  const deviceFields = useMemo(() => {
    if (!selectedDevice) return null;
    return fields.device[selectedDevice.engine];
  }, [fields, selectedDevice]);

  return (
    <div className="ac-workspace">
      <div className="ac-overview-actions">
        <div className="ac-options">
          <ServiceDrawer
            status={status}
            presentation={presentation}
            onAction={onAction}
            conflicts={conflicts}
            logs={logs}
            onLoadLogs={onLoadLogs}
            busy={busy}
            t={t}
          />
          {onOpenSettings ? (
            <Button variant="outline" size="sm" type="button" onClick={onOpenSettings}>
              <Settings2 />
              {_('Global settings')}
            </Button>
          ) : null}
        </div>
        <span>
          {status?.interface} {status?.version && ' · ' + status.version}
        </span>
      </div>

      <div className="ac-workspace-body">
        {/*
         * On a narrow viewport the rail becomes a collapsible panel
         * instead of a column: the speaker list is navigation, and on a
         * phone-sized screen the speaker's own controls matter more
         * than the list.
         */}
        <div className={'ac-rail-panel' + (railOpen ? ' is-open' : '')}>
          <button
            type="button"
            className="ac-rail-toggle"
            aria-expanded={railOpen}
            onClick={() => setRailOpen((open) => !open)}
          >
            {_('Speakers')} ({devices.length})
          </button>
          <DeviceRail
            devices={devices}
            selectedKey={selectedKey}
            onSelect={(key) => {
              onSelect(key);
              setRailOpen(false);
            }}
            onScan={onScan}
            scanState={scanControls}
            presentation={presentation}
            t={t}
          />
        </div>

        <main className="ac-main">
          {selectedDevice ? (
            <>
              <DeviceHero device={selectedDevice} presentation={presentation} t={t} />
              <Signal
                device={selectedDevice}
                status={status}
                scan={scanState}
                busy={busy}
                disabled={deviceValues[selectedDevice.section]?.enabled === '0'}
                onScan={onScan}
                presentation={presentation}
                t={t}
              />
              <DeviceEditor
                busy={busy}
                main={mainValues}
                device={selectedDevice}
                values={selectedDevice.section ? deviceValues[selectedDevice.section] : null}
                fields={deviceFields}
                rules={rules}
                onChange={onDeviceChange}
                presentation={presentation}
                t={t}
                inheritLabel={inheritLabel}
              />
            </>
          ) : (
            <EmptyWorkspace onScan={onScan} scanState={scanControls} t={t} />
          )}
        </main>
      </div>
    </div>
  );
}
