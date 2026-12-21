import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditLock } from './components/field.jsx';
import { Alert } from './components/feedback.jsx';
import { PageChrome } from './components/chrome.jsx';
import { ThemeContext } from './components/theme-context.jsx';
import { Workspace } from './components/workspace.jsx';
import { SettingsPage } from './components/settings-page.jsx';
import { createRules } from './lib/rules.js';
import { createFields } from './lib/fields.js';
import { createPresentation } from './lib/presentation.js';
import { createTranslator, readLanguage, writeLanguage } from './lib/i18n.js';
import { applyTheme, detectTheme, writeTheme } from './lib/theme.js';
import { applySnapshot, createPoller, POLL_SECONDS } from './lib/polling.js';
import { modeFromLocation } from './lib/navigation.js';
import { buildCanonicalConfig } from './lib/config.js';
import { interfaceOptionsFrom, interfaceValue, withInterfaceSelect } from './lib/interfaces.js';
import { deviceKey, duplicateNames, groupDevices, mergeDevices, readState } from './lib/model.js';

function message(error) {
  return error && error.message ? error.message : String(error);
}

/**
 * The AirBridge application.
 *
 * The URL hash selects the page: the empty hash is the device workspace and
 * `#settings` is the global configuration. Both pages stay inside this one
 * LuCI view, sharing its chrome, polling, save logic and preference state.
 */
export function App({ context }) {
  const services = context.services;
  const [mode, setMode] = useState(() => modeFromLocation(window.location));

  useEffect(() => {
    // Old LuCI bookmarks use a path alias. Convert it to the single-view URL.
    const canonical = window.location.pathname.replace(/\/settings\/?$/, '');
    if (canonical !== window.location.pathname)
      window.history.replaceState(null, '', canonical + window.location.search + '#settings');
    const syncMode = () => setMode(modeFromLocation(window.location));
    window.addEventListener('hashchange', syncMode);
    window.addEventListener('popstate', syncMode);
    return () => {
      window.removeEventListener('hashchange', syncMode);
      window.removeEventListener('popstate', syncMode);
    };
  }, []);

  const navigate = useCallback((nextMode) => {
    const hash = nextMode === 'settings' ? '#settings' : '';
    if (window.location.hash === hash) return;
    window.history.replaceState(null, '', window.location.pathname + window.location.search + hash);
    setMode(nextMode);
  }, []);

  const openSettings = useCallback(() => {
    const hash = '#settings';
    if (window.location.hash === hash) return;
    window.history.pushState(null, '', window.location.pathname + window.location.search + hash);
    setMode('settings');
  }, []);

  // `luciTranslate` is LuCI's server-side `_` (compiled .lmo). It may be
  // undefined in a test harness; createTranslator tolerates that.
  const luciTranslate = services.t;

  // The language preference lives in localStorage (airconnect.lang) and is
  // independent of LuCI's global language, so a switch is instant and
  // pure-frontend. The translator falls back to LuCI's `_` for strings the
  // built-in table does not cover.
  const [lang, setLang] = useState(readLanguage);
  const t = useMemo(() => createTranslator(lang, luciTranslate), [lang, luciTranslate]);

  // The theme is a pure-frontend preference as well. It is applied to the
  // `.ac-root` element, which the LuCI view creates outside the React tree,
  // so the host element comes in through the context.
  const themeHost = context.themeHost || null;
  const [theme, setTheme] = useState(detectTheme);

  const setLanguage = useCallback((next) => {
    writeLanguage(next);
    setLang(next);
  }, []);

  const setThemePreference = useCallback((next) => {
    writeTheme(next);
    setTheme(next);
  }, []);

  useEffect(() => {
    applyTheme(themeHost, theme);
  }, [themeHost, theme]);

  const rules = useMemo(() => createRules(t), [t]);
  const fields = useMemo(() => createFields(t), [t]);
  const presentation = useMemo(() => createPresentation(t), [t]);
  const inheritLabel = useMemo(() => t('Inherit global setting'), [t]);

  const [ready, setReady] = useState(false);
  const [fatal, setFatal] = useState(null);
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState(null);
  const [scan, setScan] = useState({
    running: false,
    error: null,
    last_scan: null,
    disabled: true,
  });
  const [mainValues, setMainValues] = useState({});
  const [deviceValues, setDeviceValues] = useState({});
  const [interfaceOptions, setInterfaceOptions] = useState(null);
  const [configured, setConfigured] = useState([]);
  const [saveState, setSaveState] = useState({
    text: t('No unsaved changes'),
    tone: 'idle',
  });
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState(null);
  const [selection, setSelection] = useState(null);
  const saving = useRef(false);
  const lastUpdated = useRef(null);
  const lastReply = useRef(null);

  // The poller owns the four polling promises (interval, hidden tab, one
  // request in flight, backoff). It only ever touches the live snapshot and
  // the scan state - never the form, which belongs to the user until they
  // save.
  const poller = useMemo(
    () =>
      createPoller({
        fetch: () => services.status(),
        onSnapshot: (data) => {
          lastUpdated.current = new Date().toLocaleTimeString();
          setStatusError(null);
          // A successful retry must clear an error even when the payload is unchanged.
          const key = JSON.stringify(data);
          if (key === lastReply.current) return;
          lastReply.current = key;
          const snapshot = applySnapshot(data);
          setStatus(snapshot.status);
          setScan(snapshot.scan);
        },
        onError: (error) => {
          setStatusError(message(error));
        },
        isHidden: () => typeof document !== 'undefined' && document.hidden === true,
      }),
    [services],
  );

  const refresh = useCallback(() => poller.tick(), [poller]);

  // Check once near the end of the SSDP + mDNS window, then leave longer
  // scans to the normal poller. Its visibility, backoff and request limits apply.
  useEffect(() => {
    if (!scan.running) return;
    const timer = setTimeout(refresh, scan.broadcastOnly ? 1800 : 5000);
    return () => clearTimeout(timer);
  }, [scan.running, scan.broadcastOnly, refresh]);

  const reload = useCallback(async () => {
    await services.loadConfig();
    const state = readState({
      get: (section, option) => services.get(section, option),
      sections: (type, callback) => services.sections(type, callback),
    });
    // uci may not hold an interface yet; show the one the service will
    // actually bind to (config.uc's default) rather than an empty select.
    state.main.interface = interfaceValue(state.main.interface);
    setMainValues(state.main);
    setDeviceValues(state.devices);
    setConfigured(state.sections);
    try {
      setInterfaceOptions(interfaceOptionsFrom(await services.interfaces(), state.main.interface));
    } catch (error) {
      setInterfaceOptions(null);
    }
  }, [services]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await reload();
        await refresh();
        if (!cancelled) setReady(true);
      } catch (error) {
        if (!cancelled) setFatal(message(error));
      }
    })();
    const tick = () => {
      refresh();
    };
    services.pollAdd(tick, POLL_SECONDS);
    return () => {
      cancelled = true;
      services.pollRemove(tick);
    };
  }, [services, reload, refresh]);

  const dirty = useCallback(() => {
    setSaveState({ text: t('Unsaved changes'), tone: 'warning' });
  }, [t]);

  const setMain = useCallback(
    (field, value) => {
      if (saving.current) return;
      setMainValues((previous) => Object.assign({}, previous, { [field]: value }));
      services.set('main', field, value);
      dirty();
    },
    [services, dirty],
  );

  const setDevice = useCallback(
    (section, field, value) => {
      if (saving.current) return;
      if (section == null) return;
      setDeviceValues((previous) =>
        Object.assign({}, previous, {
          [section]: Object.assign({}, previous[section] || {}, {
            [field]: value,
          }),
        }),
      );
      services.set(section, field, value);
      dirty();
    },
    [services, dirty],
  );

  const configure = useCallback(
    (device) => {
      if (saving.current) return;
      const sid = services.add('device');
      services.set(sid, 'engine', device.engine);
      services.set(sid, 'udn', device.udn);
      services.set(sid, 'enabled', '1');
      setDeviceValues((previous) =>
        Object.assign({}, previous, {
          [sid]: { engine: device.engine, udn: device.udn, enabled: '1' },
        }),
      );
      setConfigured((previous) =>
        previous.concat([
          {
            name: sid,
            engine: device.engine,
            udn: device.udn,
            removed: false,
          },
        ]),
      );
      dirty();
    },
    [services, dirty],
  );

  // The canonical payload the manager validates: the main section from uci,
  // and every device section - including ones added in this session, which
  // some LuCI versions only expose through uci.sections after a save.
  const buildConfig = useCallback(() => {
    const seen = new Set();
    return buildCanonicalConfig({
      get: (pkg, section, option) => services.get(section, option),
      sections: (pkg, type, callback) => {
        services.sections(type, (section) => {
          seen.add(section['.name']);
          callback(section);
        });
        for (const item of configured) {
          if (type !== 'device' || seen.has(item.name) || item.removed) continue;
          callback(
            Object.assign({}, deviceValues[item.name] || {}, {
              '.name': item.name,
              '.type': type,
            }),
          );
        }
      },
    });
  }, [services, configured, deviceValues]);

  const handleSave = useCallback(async () => {
    setSaveState({ text: t('Validating…'), tone: 'idle' });
    try {
      const result = await services.validate(buildConfig());
      if (!result || !result.ok) {
        const errors = (result && result.errors) || [t('Configuration validation failed.')];
        throw new Error(errors.join('\n'));
      }
      await services.save();
      // uci.save() replaces anonymous section IDs. Rebind the form while
      // preserving selection by engine + UDN before accepting another edit.
      await reload();
      setSaveState({ text: t('Saved; pending apply'), tone: 'idle' });
      await services.changesInit();
    } catch (error) {
      setSaveState({ text: t('Not saved — check settings'), tone: 'warning' });
      services.notify(message(error), 'danger');
      throw error;
    }
  }, [services, buildConfig, reload, t]);

  const handleSaveApply = useCallback(async () => {
    await handleSave();
    try {
      setSaveState({ text: t('Applying…'), tone: 'idle' });
      await services.changesApply(true);
      // LuCI owns apply/rollback notifications; a status read only
      // reports processes.
      setSaveState({
        text: t('Apply requested — check LuCI confirmation'),
        tone: 'idle',
      });
      await refresh();
    } catch (error) {
      setSaveState({
        text: t('Apply failed — changes remain pending'),
        tone: 'warning',
      });
      throw error;
    }
  }, [handleSave, services, refresh, t]);

  const runAction = useCallback(
    async (action) => {
      if (saving.current) return;
      setBusy(true);
      try {
        const result = await services.action(action);
        if (!result || !result.ok)
          throw new Error((result && result.error) || t('Service action failed.'));
        await refresh();
      } catch (error) {
        services.notify(message(error), 'danger');
      } finally {
        setBusy(false);
      }
    },
    [services, refresh, t],
  );

  const runScan = useCallback(async () => {
    if (saving.current) return;
    setBusy(true);
    try {
      const result = await services.scan();
      if (!result || !result.ok)
        throw new Error((result && result.error) || t('Could not start discovery.'));
      await refresh();
    } catch (error) {
      services.notify(message(error), 'danger');
    } finally {
      setBusy(false);
    }
  }, [services, refresh, t]);

  const loadLogs = useCallback(async () => {
    const result = await services.logs();
    if (!Array.isArray(result.lines)) throw new Error(t('The log response was invalid.'));
    return { lines: result.lines, truncated: !!result.truncated };
  }, [services, t]);

  // Keep device identity and form state through a failed poll, but expire
  // every live indicator together, including those in the service drawer.
  const liveStatus = statusError === null ? status : null;
  const model = useMemo(
    () => ({ status, configured, deviceValues }),
    [status, configured, deviceValues],
  );
  const devices = useMemo(() => {
    const list = mergeDevices(model);
    return liveStatus
      ? list
      : list.map((device) => ({
          ...device,
          online: null,
          broadcasting: null,
          control_ms: null,
          playback_state: null,
          playback_observed_at: null,
        }));
  }, [model, liveStatus]);
  const duplicates = useMemo(() => duplicateNames(model), [model]);

  const mainFields = useMemo(
    () =>
      withInterfaceSelect(
        fields.main.map((field) =>
          field.name === 'codec' && mainValues.aircast === '1'
            ? { ...field, options: field.options.filter((item) => item.value !== 'pcm') }
            : field,
        ),
        interfaceOptions,
      ),
    [fields, interfaceOptions, mainValues.aircast],
  );

  // Only a deliberate selection can open a saved profile. Without one, a
  // new live reply takes precedence over the previous offline history.
  const { speakers, profiles } = useMemo(() => groupDevices(devices), [devices]);
  const matches = (device) => deviceKey(device.engine, device.udn) === selection?.key;
  const selectedDevice =
    speakers.find(matches) || (selection?.profile && profiles.find(matches)) || speakers[0] || null;
  const selectedKey = selectedDevice ? deviceKey(selectedDevice.engine, selectedDevice.udn) : null;

  const handleDeviceChange = useCallback(
    (section, field, value) => {
      if (field === '__configure__') {
        configure(value);
        setSelection({ key: deviceKey(value.engine, value.udn) });
        return;
      }
      setDevice(section, field, value);
    },
    [configure, setDevice],
  );

  const withBusy = async (task) => {
    if (saving.current || busy) return;
    saving.current = true;
    setBusy(true);
    try {
      await task();
    } catch {
      // The action has already updated the status or shown a notification.
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  if (fatal) {
    return (
      <Alert tone="destructive">
        {t('Could not load settings. ')}
        {fatal}
      </Alert>
    );
  }

  if (!ready) {
    return (
      <div className="ac-loading-state">
        <div className="ac-loading-line ac-loading-line-wide" />
        <div className="ac-loading-line" />
        <div className="ac-loading-block" />
        <span>{t('Loading speakers and status…')}</span>
      </div>
    );
  }

  // The provider is what lets portalled content (the drawer, the select menu)
  // pick the same palette as the card it belongs to.
  const chrome = (body) => (
    <ThemeContext.Provider value={theme}>
      <PageChrome
        themeHost={themeHost}
        theme={theme}
        lang={lang}
        onLanguageChange={setLanguage}
        onThemeChange={setThemePreference}
        t={t}
        status={liveStatus}
        saveState={saveState}
        busy={busy}
        onSave={() => withBusy(handleSave)}
        onSaveApply={() => withBusy(handleSaveApply)}
        onReset={() => window.location.reload()}
        onRefresh={mode === 'overview' ? () => refresh() : null}
        onBack={mode === 'settings' ? () => navigate('overview') : null}
      >
        {statusError !== null && (
          <Alert tone="destructive">
            {t('Status unavailable. Displayed information may be stale. ')}
            {statusError} {lastUpdated.current && t('Last update') + ' ' + lastUpdated.current}
          </Alert>
        )}
        {mode === 'overview' && liveStatus && !scan.broadcastOnly && scan.error && (
          <Alert>{presentation.scanStatus(scan).text}</Alert>
        )}
        <EditLock.Provider value={busy}>{body}</EditLock.Provider>
      </PageChrome>
    </ThemeContext.Provider>
  );

  if (mode === 'settings') {
    return chrome(
      <SettingsPage
        fields={mainFields}
        model={mainValues}
        set={setMain}
        rules={rules}
        t={t}
        inheritLabel={inheritLabel}
      />,
    );
  }

  return chrome(
    <Workspace
      status={liveStatus}
      presentation={presentation}
      speakers={speakers}
      profiles={profiles}
      selectedKey={selectedKey}
      selectedDevice={selectedDevice}
      deviceValues={deviceValues}
      mainValues={mainValues}
      fields={fields}
      rules={rules}
      scanState={liveStatus ? scan : { disabled: true, unavailable: true }}
      saveState={saveState}
      busy={busy}
      conflicts={liveStatus?.conflicts || []}
      logs={logs}
      onSelect={setSelection}
      onDeviceChange={handleDeviceChange}
      onScan={runScan}
      onAction={runAction}
      onLoadLogs={async () => {
        try {
          setLogs(await loadLogs());
        } catch (error) {
          services.notify(message(error), 'danger');
        }
      }}
      onOpenSettings={openSettings}
      t={t}
      inheritLabel={inheritLabel}
    />,
  );
}
