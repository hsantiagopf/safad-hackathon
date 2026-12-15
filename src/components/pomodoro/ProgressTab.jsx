import React, { useEffect, useState } from 'react';
import { Check, Download, Upload, Gift, Sparkles, History } from 'lucide-react';
import {
  STUDY_ACHIEVEMENTS,
  FLOW_LEVELS,
  REWARD_ECONOMY,
  getChestOddsPct,
  getDurationLuckBonus,
} from '../../utils/pomodoro';
import { formatNumber, getRarityTone } from '../ui/tokens';

/** Progreso hacia cada logro (mismas condiciones que evaluateNewAchievements) */
function getAchievementProgress(id, rewards) {
  const blocks = rewards.totalBlocksCompleted || 0;
  const minutes = rewards.totalMinutesStudied || 0;
  const map = {
    first_block: [blocks, 1],
    five_blocks: [blocks, 5],
    fifteen_blocks: [blocks, 15],
    combo_3x: [rewards.bestComboEver || 0, 3],
    combo_5x: [rewards.bestComboEver || 0, 5],
    deep_50m: [rewards.longestBlockMinutes || 0, 50],
    ultradian_master: [rewards.longestBlockMinutes || 0, 90],
    total_2h: [minutes, 120],
    total_10h: [minutes, 600],
    collector_3: [(rewards.unlockedArtifacts || []).length, 3],
    lucky_epic: [rewards.epicOrLegendaryChestsOpened || 0, 1],
    self_reward_1: [rewards.customRewardsClaimedCount || 0, 1],
  };
  const [current, target] = map[id] || [0, 1];
  return { current: Math.min(current, target), target, pct: Math.min(100, Math.round((current / target) * 100)) };
}

function SectionTitle({ children, aside }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="flow-eyebrow" style={{ color: 'var(--flow-fg-2)' }}>
        {children}
      </h3>
      {aside && (
        <span className="text-xs" style={{ color: 'var(--flow-fg-3)' }}>
          {aside}
        </span>
      )}
    </div>
  );
}

/**
 * Pestaña Progreso: ruta de rangos, misiones, cofre (probabilidades y pity),
 * logros con progreso, historial y respaldo.
 */
const FIRST_VISIBLE = 8;
const PAGE_SIZE = 30;

/**
 * Historial de bloques: la ventana reciente que ya está en memoria y, con "Ver más", páginas anteriores
 * cargadas bajo demanda desde el almacenamiento. Se monta de nuevo cuando cambia la entrada más reciente.
 */
function HistoryBlock({ recent, loadOlder, countAll }) {
  const [visible, setVisible] = useState(FIRST_VISIBLE);
  const [older, setOlder] = useState([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(null);

  useEffect(() => {
    let alive = true;
    countAll?.()
      .then((n) => alive && setTotal(n))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const known = new Set(recent.map((s) => s.id));
  const all = [...recent, ...older.filter((s) => !known.has(s.id))];
  const totalCount = Math.max(total ?? 0, all.length);
  const shown = all.slice(0, visible);
  const canShowMore = shown.length < totalCount;

  const showMore = async () => {
    const target = visible + PAGE_SIZE;
    if (target > all.length && all.length < totalCount) {
      setLoading(true);
      try {
        const page = await loadOlder(all[all.length - 1], PAGE_SIZE);
        setOlder((prev) => [...prev, ...page.items]);
        if (!page.items.length) setTotal(all.length);
      } catch (error) {
        console.error('No se pudo cargar el historial anterior', error);
      } finally {
        setLoading(false);
      }
    }
    setVisible(target);
  };

  return (
    <>
      <SectionTitle aside={totalCount ? `Mostrando ${shown.length} de ${totalCount}` : null}>
        <span className="inline-flex items-center gap-1.5">
          <History className="w-3.5 h-3.5" aria-hidden="true" />
          Historial de bloques
        </span>
      </SectionTitle>
      {shown.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--flow-fg-3)' }}>
          Completa tu primer bloque hasta 00:00 y aparecerá aquí con lo que ganaste.
        </p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((ses) => (
            <HistoryRow key={ses.id} ses={ses} />
          ))}
        </ul>
      )}
      {canShowMore && (
        <button type="button" onClick={showMore} disabled={loading} className="flow-btn flow-btn-ghost self-start px-3.5 py-2 text-sm">
          {loading ? 'Cargando…' : 'Ver más'}
        </button>
      )}
    </>
  );
}

function HistoryRow({ ses }) {
  const tone = getRarityTone(ses.chestRarity);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 border-t" style={{ borderColor: 'var(--flow-line)' }}>
      <div className="min-w-0">
        <p className="text-sm font-semibold truncate">{ses.intention}</p>
        <p className="text-xs" style={{ color: 'var(--flow-fg-3)' }}>
          {ses.timestamp ? new Date(ses.timestamp).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) + ' · ' : ''}
          {ses.minutes} min · {ses.profileName} · <span style={{ color: tone.c1 }}>Cofre {ses.chestRarity}</span>
        </p>
      </div>
      <span className="flow-num text-xs shrink-0" style={{ color: 'var(--flow-amber-soft)' }}>
        +{formatNumber(ses.coinsEarned)} 💎 · +{formatNumber(ses.xpEarned)} XP
      </span>
    </li>
  );
}

export function ProgressTab({ ctx }) {
  const { pomodoro, levelInfo, dailyQuests, artifactBonuses, onExportData, onImportData } = ctx;
  const { rewards, config, claimDailyQuest } = pomodoro;
  const unlocked = rewards.unlockedAchievements || [];
  const history = rewards.sessionHistory || [];

  const luck = (artifactBonuses.luckBoost || 0) + getDurationLuckBonus(config.focusMinutes);
  const odds = getChestOddsPct(luck);
  const pity = Math.min(REWARD_ECONOMY.LEGENDARY_PITY_BLOCKS, rewards.pityCounter || 0);
  const legendaryIn = Math.max(1, REWARD_ECONOMY.LEGENDARY_PITY_BLOCKS - pity);

  return (
    <div className="flex flex-col gap-4">
      {/* ===== Rango y ruta de niveles ===== */}
      <section className="flow-panel flow-topbar p-5 sm:p-6 flex flex-col gap-5" aria-label="Nivel y rango">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <span
            className={`relative w-20 h-20 shrink-0 rounded-3xl bg-gradient-to-br ${levelInfo.badgeColor} flex items-center justify-center text-4xl border border-white/25 overflow-hidden`}
            style={{ boxShadow: '0 0 34px -6px rgba(139, 92, 246, 0.8), inset 0 1px 0 rgba(255,255,255,0.3)' }}
            aria-hidden="true"
          >
            <span className="absolute inset-0 bg-gradient-to-t from-black/20 via-white/10 to-white/30" />
            <span className="relative float-bob" style={{ filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.6))' }}>
              {levelInfo.icon}
            </span>
          </span>
          <div className="flex-1 min-w-0 flex flex-col gap-1.5">
            <span className="flow-eyebrow" style={{ color: 'var(--flow-indigo-soft)' }}>
              Nivel {levelInfo.level} de {FLOW_LEVELS.length} · Rango neurocognitivo
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">{levelInfo.title}</h2>
            <span className="flow-bar block mt-1" style={{ height: 8 }} aria-hidden="true">
              <span className="flow-fill-brand" style={{ width: `${levelInfo.progressPct}%` }} />
            </span>
            <span className="text-sm" style={{ color: 'var(--flow-fg-3)' }}>
              <span className="flow-num" style={{ color: 'var(--flow-fg)' }}>
                {formatNumber(levelInfo.currentXp)} XP
              </span>{' '}
              ·{' '}
              {levelInfo.isMaxLevel
                ? 'Rango máximo alcanzado'
                : `faltan ${formatNumber(levelInfo.xpNeededForNext)} XP para ${levelInfo.nextLevelIcon} ${levelInfo.nextLevelTitle}`}
            </span>
          </div>
        </div>

        {/* Ruta de los 15 rangos */}
        <ol className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1" aria-label="Ruta de rangos">
          {FLOW_LEVELS.map((lvl) => {
            const reached = lvl.level <= levelInfo.level;
            const current = lvl.level === levelInfo.level;
            return (
              <li
                key={lvl.level}
                title={`Nivel ${lvl.level}: ${lvl.title} (${formatNumber(lvl.minXp)} XP)`}
                className={`shrink-0 w-12 flex flex-col items-center gap-1 py-2 rounded-xl border ${current ? 'border-[rgba(129,140,248,0.6)]' : 'border-transparent'}`}
                style={current ? { background: 'rgba(99,102,241,0.14)' } : undefined}
              >
                <span className={`text-xl ${reached ? '' : 'grayscale opacity-35'}`} aria-hidden="true">
                  {lvl.icon}
                </span>
                <span className="flow-num text-[11px]" style={{ color: reached ? 'var(--flow-fg-2)' : 'var(--flow-fg-3)' }}>
                  {lvl.level}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* ===== Misiones ===== */}
        <section className="flow-panel p-5 flex flex-col gap-4" aria-label="Misiones de hoy">
          <SectionTitle aside="Solo cuentan bloques completos hasta 00:00 · reinician cada día">Misiones de hoy</SectionTitle>
          <ul className="flex flex-col gap-2.5">
            {dailyQuests.map((q) => {
              const ready = q.completed && !q.claimed;
              return (
                <li
                  key={q.id}
                  className="flow-panel-subtle px-3.5 py-3 flex items-center gap-3"
                  style={ready ? { borderColor: 'rgba(245,158,11,0.45)', background: 'rgba(245,158,11,0.06)' } : undefined}
                >
                  <span className="text-2xl shrink-0" aria-hidden="true">
                    {q.icon}
                  </span>
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <span className="text-sm font-bold">
                      {q.title}{' '}
                      <span className="flow-num text-xs font-bold" style={{ color: 'var(--flow-amber-soft)' }}>
                        +{q.rewardCoins} 💎 · +{q.rewardXp} XP
                      </span>
                    </span>
                    <span className="text-xs" style={{ color: 'var(--flow-fg-3)' }}>
                      {q.desc}
                    </span>
                    <span className="flow-bar block" style={{ height: 5 }} aria-hidden="true">
                      <span className={q.completed ? 'flow-fill-goal' : 'flow-fill-brand'} style={{ width: `${q.progressPct}%` }} />
                    </span>
                  </div>
                  <div className="shrink-0">
                    {q.claimed ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold" style={{ color: 'var(--flow-emerald-soft)' }}>
                        <Check className="w-4 h-4" /> Hecha
                      </span>
                    ) : ready ? (
                      <button type="button" onClick={() => claimDailyQuest(q.id)} className="flow-btn flow-btn-reward flow-claim-pulse px-3 py-1.5 text-xs rounded-lg">
                        <Gift className="w-3.5 h-3.5" />
                        Reclamar
                      </button>
                    ) : (
                      <span className="flow-num text-xs" style={{ color: 'var(--flow-fg-3)' }}>
                        {q.current}/{q.target}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* ===== Cofre: probabilidades y pity ===== */}
        <section className="flow-panel p-5 flex flex-col gap-4" aria-label="Probabilidades del cofre">
          <SectionTitle aside={`Con tu perfil de ${config.focusMinutes} min y tus artefactos`}>Cofre al terminar cada bloque</SectionTitle>
          <ul className="flex flex-col gap-2">
            {['Legendario', 'Épico', 'Raro', 'Común'].map((rarity) => {
              const tone = getRarityTone(rarity);
              const value = odds[rarity];
              return (
                <li key={rarity} className="grid grid-cols-[5.5rem_minmax(0,1fr)_3.25rem] items-center gap-3 text-[13px]">
                  <span className="font-bold" style={{ color: tone.c1 }}>
                    {rarity}
                  </span>
                  <span className="flow-bar block" style={{ height: 8 }} aria-hidden="true">
                    <span style={{ width: `${value}%`, background: `linear-gradient(90deg, ${tone.c1}, ${tone.c2})`, boxShadow: `0 0 10px ${tone.c1}66` }} />
                  </span>
                  <span className="flow-num text-right" style={{ color: 'var(--flow-fg-2)' }}>
                    {value.toFixed(value < 10 ? 1 : 0)}%
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="flow-panel-sunken p-3.5 flex flex-col gap-2">
            <span className="text-sm font-bold flex items-start gap-2">
              <Sparkles className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--flow-amber-soft)' }} aria-hidden="true" />
              <span>
                Legendario garantizado en{' '}
                <span className="flow-num" style={{ color: 'var(--flow-amber-soft)' }}>
                  {legendaryIn}
                </span>{' '}
                {legendaryIn === 1 ? 'bloque' : 'bloques'}
              </span>
            </span>
            <span className="flex gap-1" aria-label={`${pity} de ${REWARD_ECONOMY.LEGENDARY_PITY_BLOCKS} bloques hacia el legendario garantizado`}>
              {Array.from({ length: REWARD_ECONOMY.LEGENDARY_PITY_BLOCKS }).map((_, i) => (
                <span
                  key={i}
                  className="h-1.5 flex-1 rounded-full"
                  style={{
                    background: i < pity ? 'linear-gradient(90deg, #fcd34d, #f97316)' : 'rgba(255,255,255,0.08)',
                    boxShadow: i < pity ? '0 0 8px rgba(249,115,22,0.5)' : undefined,
                  }}
                />
              ))}
            </span>
            <span className="text-xs" style={{ color: 'var(--flow-fg-3)' }}>
              El bonus del cofre es un % del bloque: común +8 %, raro +25 %, épico +50 %, legendario +100 %. Los bloques de 35+ y 50+ min y la Brújula de Dopamina suben la suerte.
            </span>
          </div>
        </section>
      </div>

      {/* ===== Logros ===== */}
      <section className="flow-panel p-5 flex flex-col gap-4" aria-label="Logros">
        <SectionTitle aside={`${unlocked.length} de ${STUDY_ACHIEVEMENTS.length} · ${formatNumber(rewards.totalMinutesStudied || 0)} min verificados`}>Logros</SectionTitle>
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {STUDY_ACHIEVEMENTS.map((ach) => {
            const isUnlocked = unlocked.includes(ach.id);
            const prog = getAchievementProgress(ach.id, rewards);
            return (
              <li
                key={ach.id}
                className={`relative flow-panel-subtle px-3 pt-4 pb-3 flex flex-col items-center text-center gap-1.5 overflow-hidden ${isUnlocked ? 'rarity-shine' : ''}`}
                style={isUnlocked ? { borderColor: 'rgba(251,191,36,0.4)' } : undefined}
              >
                <span
                  className={`w-12 h-12 rounded-full flex items-center justify-center text-2xl ${isUnlocked ? '' : 'grayscale opacity-45'}`}
                  style={
                    isUnlocked
                      ? { background: 'radial-gradient(circle at 35% 30%, #fde68a, #f59e0b 55%, #92400e)', boxShadow: '0 0 18px rgba(245,158,11,0.45)' }
                      : { border: '1.5px dashed rgba(255,255,255,0.18)' }
                  }
                  aria-hidden="true"
                >
                  {ach.icon}
                </span>
                <span className="text-[13px] font-bold leading-tight" style={{ color: isUnlocked ? 'var(--flow-fg)' : 'var(--flow-fg-2)' }}>
                  {ach.title}
                </span>
                <span className="text-xs leading-snug" style={{ color: 'var(--flow-fg-3)' }}>
                  {ach.desc}
                </span>
                {isUnlocked ? (
                  <span className="text-xs font-bold" style={{ color: 'var(--flow-amber-soft)' }}>
                    Desbloqueado · {ach.rewardCoins > 0 ? `+${ach.rewardCoins} 💎 · ` : ''}+{ach.rewardXp} XP
                  </span>
                ) : (
                  <span className="w-full flex flex-col gap-1 mt-0.5">
                    <span className="flow-bar block" style={{ height: 4 }} aria-hidden="true">
                      <span className="flow-fill-brand" style={{ width: `${prog.pct}%` }} />
                    </span>
                    <span className="flow-num text-[11px]" style={{ color: 'var(--flow-fg-3)' }}>
                      {formatNumber(prog.current)}/{formatNumber(prog.target)}
                    </span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* ===== Historial y respaldo ===== */}
      <section className="flow-panel p-5 flex flex-col gap-4" aria-label="Historial de bloques">
        <HistoryBlock
          key={history[0]?.id ?? 'sin-historial'}
          recent={history}
          loadOlder={pomodoro.loadOlderSessions}
          countAll={pomodoro.countSessions}
        />

        {(onExportData || onImportData) && (
          <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t" style={{ borderColor: 'var(--flow-line)' }}>
            <span className="text-xs mr-auto" style={{ color: 'var(--flow-fg-3)' }}>
              Respaldo de exámenes y progreso, con firma anti-trampas.
            </span>
            {onExportData && (
              <button type="button" onClick={onExportData} className="flow-btn flow-btn-ghost px-3.5 py-2 text-sm">
                <Download className="w-4 h-4" /> Exportar
              </button>
            )}
            {onImportData && (
              <label className="flow-btn flow-btn-ghost px-3.5 py-2 text-sm focus-within:outline-2 focus-within:outline-[color:var(--flow-indigo-soft)]">
                <Upload className="w-4 h-4" /> Restaurar
                <input
                  type="file"
                  accept=".json,.gz,.ndjson,application/json,application/gzip"
                  onChange={onImportData}
                  className="sr-only"
                />
              </label>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
