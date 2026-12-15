import React, { useState, useRef, useEffect } from 'react';
import { Trash2, Plus, Lock, Clock, BookOpen } from 'lucide-react';
import {
  COLLECTIBLE_ARTIFACTS,
  REWARD_ECONOMY,
  REWARD_TIERS,
  getRewardTier,
  getLeisureCost,
  suggestRewardTier,
  normalizeCustomReward,
  studyHoursForCost,
  describeRewardLock,
} from '../../utils/pomodoro';
import { getRarityTone, formatNumber } from '../ui/tokens';

/** "≈ 2,5 h de estudio" */
function hoursLabel(cost) {
  const h = studyHoursForCost(cost);
  const rounded = h >= 10 ? Math.round(h) : Math.round(h * 2) / 2;
  return `≈ ${rounded.toLocaleString('es-ES')} h de estudio`;
}

function ArtifactTile({ art, isOwned, canAfford, coins, onBuy }) {
  const tone = getRarityTone(art.rarity);
  const rank = tone.rank;
  const style = { '--c1': tone.c1, '--c2': tone.c2 };
  const progress = Math.min(100, Math.round(((coins || 0) / art.cost) * 100));

  if (!isOwned) {
    return (
      <li style={style} className="relative flow-panel-subtle px-3 pt-5 pb-3.5 flex flex-col items-center text-center gap-1.5">
        <span className="text-4xl leading-none brightness-0 opacity-30 select-none" aria-hidden="true">
          {art.emoji}
        </span>
        <span className="flow-eyebrow mt-1" style={{ color: `color-mix(in srgb, ${tone.c1} 75%, #64748b)` }}>
          {art.rarity}
        </span>
        <span className="text-sm font-bold leading-tight" style={{ color: 'var(--flow-fg-2)' }}>
          {art.name}
        </span>
        <span className="text-xs leading-snug" style={{ color: 'var(--flow-fg-3)' }}>
          {art.bonusLabel}
        </span>
        {canAfford ? (
          <button
            type="button"
            onClick={() => onBuy(art.id)}
            title={`Desbloquear por ${formatNumber(art.cost)} cristales`}
            style={{ '--glow': tone.c1, background: `linear-gradient(135deg, ${tone.c1}, ${tone.c2})`, color: '#140c02' }}
            className="flow-btn glow-pulse mt-1.5 px-3.5 py-1.5 text-xs rounded-full"
          >
            Desbloquear · {formatNumber(art.cost)}
          </button>
        ) : (
          <div className="w-full mt-1.5 flex flex-col gap-1" title={`Necesitas ${formatNumber(art.cost)} cristales`}>
            <span className="flow-bar block" style={{ height: 5 }} aria-hidden="true">
              <span style={{ width: `${progress}%`, background: `linear-gradient(90deg, ${tone.c1}, ${tone.c2})` }} />
            </span>
            <span className="inline-flex items-center justify-center gap-1 text-xs flow-num" style={{ color: 'var(--flow-fg-3)' }}>
              <Lock className="w-3 h-3" />
              {formatNumber(art.cost)}
            </span>
            <span className="text-[11px]" style={{ color: 'var(--flow-fg-3)' }}>
              {hoursLabel(art.cost)}
            </span>
          </div>
        )}
      </li>
    );
  }

  return (
    <li
      style={style}
      title={art.desc}
      className={`flow-panel-subtle px-3 pt-5 pb-3.5 flex flex-col items-center text-center gap-1.5 overflow-hidden rarity-rim ${rank >= 1 ? 'rarity-rim-spin' : ''} ${
        rank >= 3 ? 'rarity-shine' : ''
      }`}
    >
      {rank >= 3 && <span className="rarity-rays -inset-[60%]" aria-hidden="true" />}
      <span className="rarity-orb top-1 left-1/2 -translate-x-1/2 w-32 h-32" aria-hidden="true" />
      {rank >= 2 && (
        <>
          <span className="spark" style={{ top: 18, left: '24%', animationDelay: '0.3s' }} aria-hidden="true" />
          <span className="spark" style={{ top: 54, right: '22%', animationDelay: '1.2s', width: 4, height: 4 }} aria-hidden="true" />
        </>
      )}
      <span
        className={`text-4xl leading-none select-none ${rank >= 1 ? 'float-bob' : ''}`}
        style={{ filter: `drop-shadow(0 0 14px color-mix(in srgb, ${tone.c1} 80%, transparent))` }}
        aria-hidden="true"
      >
        {art.emoji}
      </span>
      <span className="flow-eyebrow mt-1 bg-clip-text text-transparent" style={{ backgroundImage: `linear-gradient(90deg, ${tone.c1}, ${tone.c2})` }}>
        {art.rarity}
      </span>
      <span className="text-sm font-bold leading-tight">{art.name}</span>
      <span className="text-xs font-semibold leading-snug" style={{ color: tone.c1 }}>
        {art.bonusLabel}
      </span>
      <span className="text-[11px] font-bold" style={{ color: 'var(--flow-emerald-soft)' }}>
        Activo
      </span>
    </li>
  );
}

function RewardCard({ item, coins, hasBlocks, status, stamped, onRedeem, onDelete }) {
  const normalized = normalizeCustomReward(item);
  const tier = getRewardTier(normalized.tier);
  const cost = normalized.cost;
  const affordable = hasBlocks && coins >= cost;
  const locked = !status.available;
  const canRedeem = affordable && !locked;

  return (
    <li
      className="relative grid grid-cols-[4.25rem_minmax(0,1fr)] rounded-2xl overflow-hidden border"
      style={{
        borderColor: locked ? 'var(--flow-line)' : 'rgba(245,158,11,0.25)',
        background: 'linear-gradient(135deg, rgba(245,158,11,0.07), transparent 60%), var(--flow-subtle)',
      }}
    >
      {/* Talón del vale con troquel */}
      <span
        className={`relative flex items-center justify-center text-3xl border-r-2 border-dashed ${locked ? 'grayscale opacity-60' : ''}`}
        style={{ borderColor: 'rgba(245,158,11,0.25)', filter: 'drop-shadow(0 0 10px rgba(245,158,11,0.3))' }}
        aria-hidden="true"
      >
        {item.emoji}
        <span className="absolute -right-[9px] -top-[9px] w-4 h-4 rounded-full" style={{ background: 'var(--flow-base)' }} />
        <span className="absolute -right-[9px] -bottom-[9px] w-4 h-4 rounded-full" style={{ background: 'var(--flow-base)' }} />
      </span>
      <div className="px-3.5 py-3 flex flex-col gap-2 min-w-0">
        <div className="min-w-0">
          <p className="text-sm font-bold leading-snug">{item.title}</p>
          <p className="text-xs" style={{ color: 'var(--flow-fg-3)' }}>
            {tier.label}
            {normalized.hours ? ` · ${normalized.hours} h` : ''} · {hoursLabel(cost)}
          </p>
        </div>
        {locked && (
          <p className="text-xs leading-snug inline-flex items-start gap-1.5" style={{ color: status.reason === 'exam' ? 'var(--flow-rose)' : 'var(--flow-amber-soft)' }}>
            {status.reason === 'exam' ? <BookOpen className="w-3.5 h-3.5 shrink-0 mt-px" /> : <Clock className="w-3.5 h-3.5 shrink-0 mt-px" />}
            {describeRewardLock(status).replace(/^\S+\s/, '')}
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onRedeem(item, canRedeem)}
            disabled={!canRedeem}
            title={
              locked
                ? describeRewardLock(status)
                : affordable
                ? `Canjear por ${formatNumber(cost)} cristales`
                : `Te faltan ${formatNumber(Math.max(0, cost - coins))} cristales`
            }
            className={`flow-btn px-3 py-1.5 rounded-full text-xs flow-num ${canRedeem ? 'flow-btn-reward' : 'flow-btn-ghost'}`}
          >
            {canRedeem ? 'Canjear' : <Lock className="w-3 h-3" />} {formatNumber(cost)} 💎
          </button>
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            aria-label={`Eliminar premio ${item.title}`}
            title="Eliminar premio"
            className="p-1.5 rounded-md cursor-pointer transition-colors duration-150 hover:text-rose-400 focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
            style={{ color: 'var(--flow-fg-3)' }}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      {stamped && (
        <span className="stamp-in absolute right-10 top-3 px-2.5 py-0.5 rounded-md border-2 text-xs font-bold tracking-widest uppercase pointer-events-none" style={{ borderColor: 'var(--flow-emerald)', color: 'var(--flow-emerald-soft)' }}>
          Canjeado
        </span>
      )}
    </li>
  );
}

/** Formulario de premio propio: el tipo fija el rango de precio; el tiempo libre se calcula por horas */
function NewRewardForm({ onCreate }) {
  const [title, setTitle] = useState('');
  const [emoji, setEmoji] = useState('🎁');
  const [tierId, setTierId] = useState('quick');
  const [tierTouched, setTierTouched] = useState(false);
  const [cost, setCost] = useState(120);
  const [hours, setHours] = useState(2);

  const tier = getRewardTier(tierId);
  const suggested = suggestRewardTier(title);
  const effectiveCost = tier.durationBased ? getLeisureCost(hours) : Math.max(tier.min, Math.min(tier.max, Number(cost) || tier.min));

  const pickTier = (id, manual = true) => {
    const next = getRewardTier(id);
    setTierId(id);
    if (manual) setTierTouched(true);
    if (!next.durationBased) setCost((c) => Math.max(next.min, Math.min(next.max, Number(c) || next.min)));
  };

  const handleTitle = (value) => {
    setTitle(value);
    const s = suggestRewardTier(value);
    if (s && !tierTouched) pickTier(s, false);
  };

  const submit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    onCreate({ title, emoji, tier: tierId, cost: effectiveCost, hours: tier.durationBased ? hours : undefined });
    setTitle('');
    setTierTouched(false);
  };

  return (
    <form onSubmit={submit} className="flow-panel-sunken p-4 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-bold">Crea tu propio premio</span>
        <span className="text-xs" style={{ color: 'var(--flow-fg-3)' }}>
          El tipo fija el rango de precio · 1 h de ocio = {REWARD_ECONOMY.STUDY_HOURS_PER_LEISURE_HOUR} h de estudio
        </span>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={emoji}
          onChange={(e) => setEmoji(e.target.value)}
          maxLength={2}
          aria-label="Emoji del premio"
          className="w-12 h-10 rounded-lg text-center text-lg border focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
          style={{ background: 'var(--flow-base)', borderColor: 'var(--flow-line-strong)' }}
        />
        <input
          id="flow-new-reward-title"
          type="text"
          value={title}
          onChange={(e) => handleTitle(e.target.value)}
          placeholder="Ej: Salir por un helado"
          aria-label="Nombre del premio"
          className="flex-1 min-w-0 h-10 px-3 rounded-lg text-sm border focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
          style={{ background: 'var(--flow-base)', borderColor: 'var(--flow-line-strong)', color: 'var(--flow-fg)' }}
        />
      </div>

      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo de premio">
        {REWARD_TIERS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={tierId === t.id}
            onClick={() => pickTier(t.id)}
            title={`${t.examples} · ${t.durationBased ? 'según las horas' : `${t.min}–${t.max} cristales`}`}
            className={`flow-chip ${tierId === t.id ? 'is-on' : ''}`}
          >
            {t.label}
            <b className="flow-num text-[11px]" style={{ color: 'var(--flow-fg-3)' }}>
              {t.durationBased ? `${t.min}–${t.max}` : `${t.min}–${t.max}`}
            </b>
          </button>
        ))}
      </div>

      {suggested && suggested !== tierId && (
        <p className="text-xs" style={{ color: 'var(--flow-amber-soft)' }}>
          Por el nombre parece un premio de tipo «{getRewardTier(suggested).label}».{' '}
          <button type="button" onClick={() => pickTier(suggested)} className="underline underline-offset-4 font-bold cursor-pointer">
            Usar ese tipo
          </button>
        </p>
      )}

      <div className="flex flex-wrap items-end gap-3">
        {tier.durationBased ? (
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: 'var(--flow-fg-2)' }}>
            Duración del tiempo libre
            <select
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
              className="h-10 px-2.5 rounded-lg text-sm border cursor-pointer focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
              style={{ background: 'var(--flow-base)', borderColor: 'var(--flow-line-strong)', color: 'var(--flow-fg)' }}
            >
              {Array.from({ length: tier.maxHours - tier.minHours + 1 }).map((_, i) => {
                const h = tier.minHours + i;
                return (
                  <option key={h} value={h}>
                    {h} h
                  </option>
                );
              })}
            </select>
          </label>
        ) : (
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: 'var(--flow-fg-2)' }}>
            Precio ({tier.min}–{tier.max})
            <input
              type="number"
              min={tier.min}
              max={tier.max}
              step={10}
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              onBlur={() => setCost(effectiveCost)}
              className="w-28 h-10 px-3 rounded-lg text-sm flow-num border focus-visible:outline-2 focus-visible:outline-[color:var(--flow-indigo-soft)]"
              style={{ background: 'var(--flow-base)', borderColor: 'var(--flow-line-strong)', color: 'var(--flow-fg)' }}
            />
          </label>
        )}
        <div className="flex flex-col gap-0.5 mr-auto">
          <span className="flow-num text-lg" style={{ color: 'var(--flow-amber-soft)' }}>
            {formatNumber(effectiveCost)} 💎
          </span>
          <span className="text-xs" style={{ color: 'var(--flow-fg-3)' }}>
            {hoursLabel(effectiveCost)}
            {tier.cooldownHours ? ` · 1 cada ${tier.cooldownHours >= 48 ? `${tier.cooldownHours / 24} días` : `${tier.cooldownHours} h`}` : ''}
            {tier.examLock ? ` · se bloquea a < ${REWARD_ECONOMY.EXAM_LOCK_DAYS} días de un examen` : ''}
          </span>
        </div>
        <button type="submit" className="flow-btn flow-btn-primary px-4 h-10 text-sm" disabled={!title.trim()}>
          <Plus className="w-4 h-4" />
          Crear premio
        </button>
      </div>
    </form>
  );
}

/**
 * Pestaña Colección: saldo, santuario de artefactos y premios reales
 * con su tipo, equivalencia en horas de estudio y disponibilidad.
 */
export function CollectionTab({ ctx }) {
  const { pomodoro, artifactBonuses } = ctx;
  const { rewards, buyArtifact, redeemCustomReward, deleteCustomReward, addCustomReward, getCustomRewardStatus } = pomodoro;
  const [shopSubTab, setShopSubTab] = useState('real_life');
  const [stampedId, setStampedId] = useState(null);
  const stampTimer = useRef(null);

  useEffect(() => () => clearTimeout(stampTimer.current), []);

  const owned = rewards.unlockedArtifacts || [];
  const coins = rewards.coins || 0;
  const hasBlocks = (rewards.totalBlocksCompleted || 0) >= 1;
  const coinBonus = Math.min(REWARD_ECONOMY.ARTIFACT_COIN_BONUS_CAP_PCT, artifactBonuses.coinsBonusPct || 0);
  const catalog = rewards.customRewardsCatalog || [];

  const handleRedeem = (item, canRedeem) => {
    redeemCustomReward(item.id);
    if (canRedeem) {
      setStampedId(item.id);
      clearTimeout(stampTimer.current);
      stampTimer.current = setTimeout(() => setStampedId(null), 2200);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* ===== Saldo ===== */}
      <section
        className="flow-panel flow-topbar px-5 py-5 sm:px-6 grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] items-center"
        style={{ background: 'radial-gradient(70% 140% at 0% 0%, rgba(245,165,36,0.12), transparent 60%), var(--flow-card)' }}
        aria-label="Tus cristales"
      >
        <div className="flex flex-col gap-1">
          <span className="flow-eyebrow" style={{ color: 'var(--flow-amber-soft)' }}>
            Tus cristales
          </span>
          <span className="flow-num text-[clamp(2.5rem,7vw,3.5rem)] leading-none" style={{ color: 'var(--flow-amber-soft)', textShadow: '0 0 28px rgba(245,165,36,0.35)' }}>
            {formatNumber(coins)}
          </span>
          <span className="text-sm" style={{ color: 'var(--flow-fg-3)' }}>
            {hoursLabel(coins).replace('≈', 'Equivale a ≈')} · se ganan ~{REWARD_ECONOMY.CRYSTALS_PER_STUDY_HOUR} por hora
          </span>
        </div>
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            ['Cristales', `+${coinBonus}%`, `máx. +${REWARD_ECONOMY.ARTIFACT_COIN_BONUS_CAP_PCT}%`],
            ['XP', `+${artifactBonuses.xpBonusPct || 0}%`, 'artefactos'],
            ['Suerte', `+${artifactBonuses.luckBoost || 0}`, 'en cofres'],
          ].map(([label, value, hint]) => (
            <div key={label} className="flow-panel-subtle px-3 py-2">
              <dt className="flow-eyebrow" style={{ color: 'var(--flow-fg-3)' }}>
                {label}
              </dt>
              <dd className="flow-num text-lg">{value}</dd>
              <dd className="text-[11px]" style={{ color: 'var(--flow-fg-3)' }}>
                {hint}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ===== Tienda ===== */}
      <section className="flow-panel p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flow-segmented" role="tablist" aria-label="Colección">
            <button type="button" role="tab" aria-selected={shopSubTab === 'real_life'} onClick={() => setShopSubTab('real_life')} className={`flow-segment ${shopSubTab === 'real_life' ? 'is-on' : ''}`}>
              Premios <span className="hidden sm:inline">reales</span>
            </button>
            <button type="button" role="tab" aria-selected={shopSubTab === 'artifacts'} onClick={() => setShopSubTab('artifacts')} className={`flow-segment ${shopSubTab === 'artifacts' ? 'is-on' : ''}`}>
              Santuario <span className="hidden sm:inline">de artefactos</span>
            </button>
          </div>
          <span className="text-xs flow-num" style={{ color: 'var(--flow-fg-3)' }}>
            {shopSubTab === 'artifacts' ? `${owned.length} de ${COLLECTIBLE_ARTIFACTS.length} artefactos` : `${catalog.length} premios`}
          </span>
        </div>

        {shopSubTab === 'artifacts' ? (
          <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 enter">
            {COLLECTIBLE_ARTIFACTS.map((art) => (
              <ArtifactTile
                key={art.id}
                art={art}
                isOwned={owned.includes(art.id)}
                canAfford={hasBlocks && coins >= art.cost}
                coins={coins}
                onBuy={buyArtifact}
              />
            ))}
          </ul>
        ) : (
          <div className="flex flex-col gap-4 enter">
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {catalog.map((item) => (
                <RewardCard
                  key={item.id}
                  item={item}
                  coins={coins}
                  hasBlocks={hasBlocks}
                  status={getCustomRewardStatus ? getCustomRewardStatus(item.id) : { available: true }}
                  stamped={stampedId === item.id}
                  onRedeem={handleRedeem}
                  onDelete={deleteCustomReward}
                />
              ))}
            </ul>
            <NewRewardForm onCreate={addCustomReward} />
          </div>
        )}
      </section>
    </div>
  );
}
