/**
 * Formato `.safad.gz`: gzip de NDJSON, una línea por registro:
 *   header · kv* · exam* · profile* · catalog* · session* · claim* · day* · pomodoroSignature? · end(conteos)
 * El CRC de gzip detecta alteraciones; la línea final con conteos, archivos truncados.
 */
import { computePomodoroSignature, getInitialTimerConfig, validateAndSanitizePomodoroBackup } from '../../utils/pomodoro.js';
import { normalizeExams } from '../../domain/scope.js';
import { ensureIds, withRewardIds } from '../ids.js';
import {validAcademic} from '../../domain/academic.js';
import { DB_VERSION } from '../schema.js';

export const FORMAT = 'safad-backup';
export const FORMAT_VERSION = 3;
const LIST_TYPES = { exam: 'exams', profile: 'profiles', catalog: 'catalog', session: 'sessions', claim: 'claims', day: 'days' };
const emptyCounts = () => ({ kv: 0, exam: 0, profile: 0, catalog: 0, session: 0, claim: 0, day: 0 });
const fail = (message) => {
  throw new Error(message);
};

export function encodeBackup(data, { appVersion = 'dev', originId = null, now = new Date() } = {}) {
  const lines = [];
  const counts = emptyCounts();
  const add = (t, rest) => {
    lines.push(JSON.stringify({ t, ...rest }));
    if (t in counts) counts[t] += 1;
  };
  // El resumen va en la cabecera para poder comparar archivos sin descomprimirlos enteros
  const { exportedAt, originId: _origin, ...summary } = summarizeData(data);
  add('header', { format: FORMAT, formatVersion: FORMAT_VERSION, appVersion, exportedAt: now.toISOString(), dbVersion: DB_VERSION, originId, summary });
  for (const [key, value] of Object.entries(data.settings || {})) add('kv', { key, value });
  if (data.rewards) add('kv', { key: 'rewards', value: data.rewards });
  for (const [type, field] of Object.entries(LIST_TYPES)) for (const v of data[field] || []) add(type, { v });
  if (data.rewards) {
    const config = data.settings?.pomodoroConfig ?? getInitialTimerConfig();
    add('pomodoroSignature', { value: computePomodoroSignature(data.rewards, config, data.profiles || []) });
  }
  add('end', { counts: { ...counts } });
  return { lines, counts };
}

/** Interpreta las líneas y comprueba cabecera, tipos y conteos finales. No aplica todavía el anti-trampas. */
export function decodeBackup(lines) {
  let header = null;
  let end = null;
  let signature = null;
  const data = { settings: {}, rewards: null, exams: [], profiles: [], catalog: [], sessions: [], claims: [], days: [] };
  const counts = emptyCounts();
  lines.forEach((line, index) => {
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      fail('El respaldo está dañado (línea ' + (index + 1) + ')');
    }
    if (index === 0) {
      if (record?.t !== 'header' || record.format !== FORMAT) fail('El archivo no es un respaldo de Safad');
      if (!(record.formatVersion <= FORMAT_VERSION)) fail('El respaldo es de una versión más nueva de Safad');
      header = record;
    } else if (end) {
      fail('El respaldo tiene datos después del final');
    } else if (record.t === 'kv') {
      counts.kv += 1;
      if (record.key === 'rewards') data.rewards = record.value;
      else data.settings[record.key] = record.value;
    } else if (Object.hasOwn(LIST_TYPES, record.t)) {
      counts[record.t] += 1;
      data[LIST_TYPES[record.t]].push(record.v);
    } else if (record.t === 'pomodoroSignature') {
      signature = record.value;
    } else if (record.t === 'end') {
      end = record;
    } else {
      fail('El respaldo contiene un registro desconocido: ' + record.t);
    }
  });
  if (!header) fail('El archivo está vacío');
  if (!end) fail('El respaldo está incompleto (parece cortado)');
  for (const type of Object.keys(counts)) {
    if (counts[type] !== (end.counts?.[type] ?? 0)) fail('El respaldo está incompleto: faltan registros');
  }
  return { header, data, signature };
}

export const summarizeData = (data, header = {}) => ({
  ...(data.settings?.academic?.subjects?.length?{subjects:data.settings.academic.subjects.length}:{}),
  exams: data.exams.length,
  profiles: data.profiles?.length ?? 0,
  sessions: data.sessions.length,
  claims: data.claims.length,
  totalBlocks: Number(data.rewards?.totalBlocksCompleted) || 0,
  exportedAt: header.exportedAt ?? null,
  originId: header.originId ?? null,
});

/**
 * Aplica las mismas reglas anti-trampas que la importación JSON (firma y coherencia) y deja los datos listos
 * para escribirlos con importSnapshot. `trusted` es solo para los puntos de restauración de ESTE navegador: son
 * una copia literal de su propia base, así que se devuelven tal cual (no hay archivo que alguien haya editado).
 */
export function toImportable({ header, data, signature }, { trusted = false } = {}) {
  const settings = { ...data.settings };
  if(settings.academic!=null&&!validAcademic(settings.academic))fail('Catálogo académico dañado');
  let rewards = null;
  if (data.rewards) {
    const full = {
      ...data.rewards,
      sessionHistory: ensureIds(data.sessions, 'ses'),
      claimedRewardsHistory: ensureIds(data.claims, 'claim'),
      customRewardsCatalog: ensureIds(data.catalog, 'custom-rew'),
    };
    if (trusted) {
      rewards = full;
    } else {
      const validation = validateAndSanitizePomodoroBackup({
        config: settings.pomodoroConfig ?? getInitialTimerConfig(),
        customProfiles: data.profiles,
        rewards: full,
        integritySignature: signature,
      });
      if (!validation.isValid) fail(validation.error);
      rewards = validation.sanitized.rewards;
      if (settings.pomodoroConfig) settings.pomodoroConfig = validation.sanitized.config;
    }
  }
  return {
    summary: summarizeData(data, header),
    data: {
      exams: ensureIds(normalizeExams(data.exams), 'exam'),
      profiles: ensureIds(data.profiles, 'custom'),
      settings,
      rewards,
      sessions: rewards ? rewards.sessionHistory : ensureIds(data.sessions, 'ses'),
      claims: rewards ? rewards.claimedRewardsHistory : ensureIds(data.claims, 'claim'),
    },
  };
}

/**
 * Un backup JSON de versiones anteriores (array de exámenes, o { exams, pinnedExamId, pomodoro }) en la misma
 * forma importable. Reemplaza TODO: se usa donde no hay datos previos que conservar (recuperación).
 */
export function jsonToImportable(parsed) {
  const isList = Array.isArray(parsed);
  const exams = isList ? parsed : Array.isArray(parsed?.exams) ? parsed.exams : null;
  let rawPomodoro = null;
  if (!isList && parsed?.pomodoro && typeof parsed.pomodoro === 'object') rawPomodoro = parsed.pomodoro;
  else if (!isList && parsed?.rewards && parsed?.config) rawPomodoro = parsed;
  if (!exams && !rawPomodoro) fail('El archivo no contiene un formato de backup válido.');

  const settings = {};
  if (!isList && parsed.academic){
    if(!validAcademic(parsed.academic))fail('Catálogo académico dañado');
    settings.academic=parsed.academic;
  }
  let profiles = [];
  let rewards = null;
  if (rawPomodoro) {
    const validation = validateAndSanitizePomodoroBackup(rawPomodoro);
    if (!validation.isValid) fail(validation.error);
    rewards = withRewardIds(validation.sanitized.rewards);
    profiles = ensureIds(validation.sanitized.customProfiles, 'custom');
    settings.pomodoroConfig = validation.sanitized.config;
  }
  if (!isList && parsed.pinnedExamId) settings.pinnedExamId = parsed.pinnedExamId;
  const data = {
    exams: ensureIds(normalizeExams(exams ?? []), 'exam'),
    profiles,
    settings,
    rewards,
    sessions: rewards?.sessionHistory ?? [],
    claims: rewards?.claimedRewardsHistory ?? [],
  };
  const summary = summarizeData({ ...data }, { exportedAt: isList ? null : parsed.exportedAt });
  return { summary, data };
}
