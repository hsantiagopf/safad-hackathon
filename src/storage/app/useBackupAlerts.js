import { useEffect, useState } from 'react';
import { backupHealth, nudgeMessage, evictionRisk } from '../backup/health';

const EMPTY = { status: {}, link: { supported: false, linked: false }, persisted: null, usage: null, quota: null };
const NUDGE_MS = 20_000;

/** Estado del respaldo para la interfaz: salud, recordatorio (máx. 1/día) y riesgo de borrado en Safari. */
export function useBackupAlerts(persistence, { writeFailing, totalBlocks, busy, hasData }) {
  const monitor = persistence.monitor;
  const [state, setState] = useState(() => monitor?.state() ?? EMPTY);
  const [nudge, setNudge] = useState(null);

  useEffect(() => {
    if (!monitor) return undefined;
    setState(monitor.state());
    return monitor.subscribe(setState);
  }, [monitor]);

  const message = monitor ? nudgeMessage({ status: state.status, link: state.link, totalBlocks, busy, hasData }) : null;
  useEffect(() => {
    if (!message) return;
    setNudge(message);
    monitor.markNudged().catch(() => {}); // a partir de aquí hoy no se repite
  }, [message]);

  useEffect(() => {
    if (!nudge) return undefined;
    const timer = setTimeout(() => setNudge(null), NUDGE_MS);
    return () => clearTimeout(timer);
  }, [nudge]);

  return {
    state,
    health: monitor ? backupHealth({ ...state, writeFailing, hasData }) : null,
    nudge: busy ? null : nudge,
    dismissNudge: () => setNudge(null),
    eviction: monitor
      ? evictionRisk({ userAgent: globalThis.navigator?.userAgent, persisted: state.persisted, status: state.status, hasData })
      : false,
  };
}
