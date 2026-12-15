import React, { useState, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import { X, Coffee, Play, ShieldCheck, Flame, Trophy, ArrowUpRight } from 'lucide-react';
import { playChestRewardFanfare } from '../utils/audio';
import { getRarityTone, formatNumber } from './ui/tokens';
import { CHEST_COIN_BONUS_PCT, studyHoursForCost } from '../utils/pomodoro';

// Intensidad de la sorpresa por rareza
const RARITY_FX = {
  'Común': { burst: 0, embers: 10, rays: false, rays2: false, conf: false, quake: false },
  'Raro': { burst: 40, embers: 18, rays: true, rays2: false, conf: false, quake: false },
  'Épico': { burst: 90, embers: 26, rays: true, rays2: false, conf: true, quake: false },
  'Legendario': { burst: 170, embers: 36, rays: true, rays2: true, conf: true, quake: true },
};

// Rayos irregulares (anchos e intensidades variables) para que no parezcan un patrón plano
function seeded(s) {
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
function raysFor(color, seed) {
  const rnd = seeded(seed);
  const stops = [];
  let a = 0;
  while (a < 360) {
    const w = 1.5 + rnd() * 4.5;
    const g = 5 + rnd() * 13;
    const alpha = Math.round(40 + rnd() * 50).toString(16).padStart(2, '0');
    stops.push(`${color}${alpha} ${a.toFixed(1)}deg ${(a + w).toFixed(1)}deg`, `transparent ${(a + w).toFixed(1)}deg ${Math.min(360, a + w + g).toFixed(1)}deg`);
    a += w + g;
  }
  return `conic-gradient(from 0deg, ${stops.join(', ')})`;
}

function useCountUp(target, active, duration = 900) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!active) {
      setValue(0);
      return undefined;
    }
    let raf;
    const t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / duration);
      setValue(Math.round((target || 0) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, active, duration]);
  return value;
}

export function RewardChestModal({ rewardData, onClose, onStartBreak, onStartNextFocus, soundEnabled = true }) {
  const [isChestOpened, setIsChestOpened] = useState(false);
  const [stage, setStage] = useState([]); // clases de la secuencia
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const timersRef = useRef([]);
  const particlesRef = useRef([]);
  const embersRef = useRef(0);
  const rafRef = useRef(0);

  const reduceMotion =
    typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const clearTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  };

  useEffect(() => {
    if (rewardData) {
      setIsChestOpened(false);
      setStage([]);
      particlesRef.current = [];
      embersRef.current = 0;
      clearTimers();
    }
  }, [rewardData]);

  useEffect(() => () => clearTimers(), []);

  const rarity = rewardData?.chest?.rarity || 'Común';
  const tone = getRarityTone(rarity);
  const fx = RARITY_FX[rarity] || RARITY_FX['Común'];

  /* -------------------- Partículas (chispas, confeti, brasas) -------------------- */
  const sizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const host = stageRef.current;
    if (!canvas || !host) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = host.getBoundingClientRect();
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    canvas.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
  }, []);

  useEffect(() => {
    if (!rewardData || reduceMotion) return undefined;
    sizeCanvas();
    const ro = window.ResizeObserver ? new ResizeObserver(sizeCanvas) : null;
    if (ro && stageRef.current) ro.observe(stageRef.current);
    const tick = () => {
      rafRef.current = requestAnimationFrame(tick);
      const canvas = canvasRef.current;
      const host = stageRef.current;
      if (!canvas || !host) return;
      const ctx = canvas.getContext('2d');
      const w = host.clientWidth;
      const h = host.clientHeight;
      ctx.clearRect(0, 0, w, h);
      const parts = particlesRef.current;
      if (embersRef.current) {
        const live = parts.filter((p) => p.kind === 'ember').length;
        if (live < embersRef.current && Math.random() < 0.35) {
          parts.push({
            x: w / 2 + (Math.random() - 0.5) * Math.min(400, w * 0.8),
            y: 290 + Math.random() * 40,
            vx: (Math.random() - 0.5) * 0.25,
            vy: -(0.35 + Math.random() * 0.7),
            g: 0,
            d: 1,
            life: 0,
            max: 220 + Math.random() * 160,
            kind: 'ember',
            c: Math.random() < 0.7 ? tone.c1 : tone.c2,
            s: 0.8 + Math.random() * 1.6,
            ph: Math.random() * 6.28,
          });
        }
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life++;
        if (p.life > p.max) {
          parts.splice(i, 1);
          continue;
        }
        p.vx *= p.d;
        p.vy = p.vy * p.d + p.g;
        p.x += p.vx;
        p.y += p.vy;
        let fade = 1 - p.life / p.max;
        if (p.kind === 'conf') {
          p.rot += p.vr;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.cos(p.life * 0.15));
          ctx.globalAlpha = Math.min(1, fade * 1.6);
          ctx.fillStyle = p.c;
          ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
          ctx.restore();
        } else {
          if (p.kind === 'ember') {
            p.x += Math.sin(p.life * 0.03 + p.ph) * 0.25;
            fade = Math.sin((Math.PI * p.life) / p.max) * 0.85;
          }
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.max(0, fade);
          ctx.fillStyle = p.c;
          ctx.shadowColor = p.c;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.s, 0, 6.283);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.globalCompositeOperation = 'source-over';
        }
      }
      ctx.globalAlpha = 1;
    };
    tick();
    return () => {
      cancelAnimationFrame(rafRef.current);
      if (ro) ro.disconnect();
    };
  }, [rewardData, reduceMotion, sizeCanvas, tone.c1, tone.c2]);

  const burst = (small = false) => {
    const host = stageRef.current;
    if (!host || !fx.burst) return;
    const w = host.clientWidth;
    const cx = w / 2;
    const cy = small ? 30 : 190;
    const n = small ? Math.round(fx.burst * 0.35) : fx.burst;
    const pal = [tone.c1, tone.c2, '#ffffff', tone.c1];
    for (let i = 0; i < n; i++) {
      const conf = fx.conf && Math.random() < 0.55;
      const ang = small ? Math.random() * Math.PI : -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = (small ? 2 : 4) + Math.random() * (small ? 4 : 9);
      particlesRef.current.push({
        x: cx + (Math.random() - 0.5) * (small ? 120 : 60),
        y: cy,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - (small ? 0 : 2),
        g: conf ? 0.14 : 0.06,
        d: conf ? 0.982 : 0.965,
        life: 0,
        max: 70 + Math.random() * 70,
        kind: conf ? 'conf' : 'spark',
        c: pal[(Math.random() * pal.length) | 0],
        s: conf ? 4 + Math.random() * 5 : 1.2 + Math.random() * 2.2,
        rot: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 0.3,
      });
    }
  };

  // Contadores (antes del return condicional para mantener el orden de hooks)
  const counting = stage.includes('t2');
  const xpShown = useCountUpSafe(rewardData?.totalXpEarned, counting, reduceMotion);
  const coinsShown = useCountUpSafe(rewardData?.totalCoinsEarned, counting, reduceMotion, 1050);

  if (!rewardData) return null;

  const {
    studiedMinutes,
    baseXpEarned,
    baseCoinsEarned,
    chest,
    totalXpEarned,
    totalCoinsEarned,
    newComboCount,
    comboMultiplierLabel,
    microTaskCoins = 0,
    microTaskXp = 0,
    leveledUp,
    newLevelInfo,
    newlyUnlockedAchievements = [],
  } = rewardData;
  const chestPct = Math.round((CHEST_COIN_BONUS_PCT[chest?.rarity] || 0) * 100);

  // Apertura original (sonido + confeti), ahora con los colores de la rareza
  const handleOpenChest = () => {
    setIsChestOpened(true);
    if (soundEnabled) {
      playChestRewardFanfare(chest?.rarity || 'Común');
    }
    try {
      const isEpic = chest?.rarity === 'Legendario' || chest?.rarity === 'Épico';
      confetti({
        particleCount: isEpic ? 110 : 65,
        spread: isEpic ? 90 : 70,
        origin: { y: 0.6 },
        colors: [tone.c1, tone.c2, '#ffffff'],
        zIndex: 120,
      });
    } catch {
      // ignore confetti errors
    }
  };

  const add = (...cls) => setStage((prev) => Array.from(new Set([...prev, ...cls])));
  const remove = (...cls) => setStage((prev) => prev.filter((c) => !cls.includes(c)));
  const at = (ms, fn) => timersRef.current.push(setTimeout(fn, ms));

  const startSequence = () => {
    if (isChestOpened || stage.includes('shaking')) return;
    if (reduceMotion) {
      handleOpenChest();
      setStage(['opened', 'revealed', 't1', 't2', 't3', 't4', ...(leveledUp ? ['lvup'] : [])]);
      return;
    }
    add('shaking');
    at(620, () => {
      remove('shaking');
      add('opened', 'flashing', ...(fx.quake ? ['quake'] : []));
      handleOpenChest();
      burst();
    });
    at(1000, () => {
      add('revealed');
      embersRef.current = fx.embers;
    });
    at(1350, () => add('t1'));
    at(1600, () => add('t2'));
    at(2550, () => add('t3'));
    at(2800, () => {
      add('t4');
      if (leveledUp && newLevelInfo) {
        add('lvup');
        burst(true);
      }
    });
  };

  const revealed = stage.includes('revealed');

  const stageStyle = isChestOpened || stage.includes('opened')
    ? {
        '--c1': tone.c1,
        '--c2': tone.c2,
      }
    : undefined;

  const raysStyleA = { '--rays': raysFor(tone.c1, 11) };
  const raysStyleB = { '--rays': raysFor(tone.c2, 29) };

  const stageClass = [
    'chest-stage',
    ...stage,
    fx.rays ? 'has-rays' : '',
    fx.rays2 ? 'has-rays2' : '',
  ].join(' ');

  return (
    <div className="flow fixed inset-0 z-[90] overflow-y-auto bg-black/80 fade-enter" role="dialog" aria-modal="true" aria-label="Cofre de recompensa">
      <div className="min-h-full flex items-center justify-center p-4">
      <div
        ref={stageRef}
        style={stageStyle}
        className={`${stageClass} w-full max-w-lg rounded-2xl bg-[#0a0d13] zen-enter`}
      >
        <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 w-full h-full z-[6] pointer-events-none" />
        <div className="cs-flash" aria-hidden="true" />

        {/* Borde del modal con el color de la rareza tras abrir */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-2xl pointer-events-none transition-[box-shadow] duration-700"
          style={{ boxShadow: `inset 0 0 0 1px color-mix(in srgb, var(--c1) 30%, transparent)` }}
        />

        {/* Cinta de subida de nivel */}
        {leveledUp && newLevelInfo && (
          <div
            aria-live="polite"
            className="cs-lv absolute z-[8] left-1/2 top-4 flex items-center gap-3 pl-2.5 pr-4 py-2 rounded-2xl whitespace-nowrap border border-amber-300/50 bg-[#12161e]"
            style={{ boxShadow: '0 0 30px rgba(249, 115, 22, 0.3), 0 10px 30px rgba(0,0,0,0.5)' }}
          >
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center text-lg"
              style={{ background: 'linear-gradient(135deg, #fcd34d, #f97316)', boxShadow: '0 0 16px rgba(252, 211, 77, 0.55)' }}
            >
              {newLevelInfo.icon}
            </span>
            <span>
              <span className="flex items-center gap-1 text-xs text-amber-300">
                <ArrowUpRight className="w-3.5 h-3.5" /> Subiste de nivel
              </span>
              <span className="block text-sm font-semibold text-text-primary">
                Nivel {newLevelInfo.level}: {newLevelInfo.title}
              </span>
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute top-3 right-3 z-[9] w-9 h-9 rounded-lg flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-white/5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
        >
          <X className="w-4 h-4" />
        </button>

        {/* ---------------- Escena ---------------- */}
        <div className="relative h-[300px]">
          <div className="cs-rays" style={raysStyleA} aria-hidden="true" />
          <div className="cs-rays b" style={raysStyleB} aria-hidden="true" />
          <div className="cs-bloom" aria-hidden="true" />
          <div className="cs-beam" aria-hidden="true" />
          <div className="cs-floor" aria-hidden="true" />

          <button type="button" className="cs-chest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 rounded-xl" onClick={startSequence} aria-label="Abrir cofre" disabled={isChestOpened}>
            <svg viewBox="0 0 160 124" aria-hidden="true">
              <defs>
                <linearGradient id="chest-body" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="#2b3140" />
                  <stop offset="1" stopColor="#141822" />
                </linearGradient>
                <linearGradient id="chest-trim" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#9aa4b8" />
                  <stop offset=".5" stopColor="#f8fafc" />
                  <stop offset="1" stopColor="#5b6476" />
                </linearGradient>
              </defs>
              <ellipse className="mouth" cx="80" cy="56" rx="54" ry="5" />
              <g>
                <rect x="20" y="54" width="120" height="60" rx="9" fill="url(#chest-body)" stroke="#3a4152" />
                <rect x="38" y="54" width="11" height="60" fill="url(#chest-trim)" opacity=".85" />
                <rect x="111" y="54" width="11" height="60" fill="url(#chest-trim)" opacity=".85" />
                <rect x="20" y="54" width="120" height="6" fill="url(#chest-trim)" opacity=".7" />
                <rect x="70" y="60" width="20" height="24" rx="4" fill="url(#chest-trim)" />
                <circle cx="80" cy="70" r="3" fill="#141822" />
                <rect x="79" y="71" width="2" height="7" fill="#141822" />
              </g>
              <g className="lid">
                <path d="M20 56 V40 Q20 14 80 14 Q140 14 140 40 V56 Z" fill="url(#chest-body)" stroke="#3a4152" />
                <path d="M38 56 V22 Q42 17 49 16 V56 Z" fill="url(#chest-trim)" opacity=".85" />
                <path d="M111 16 Q118 17 122 22 V56 H111 Z" fill="url(#chest-trim)" opacity=".85" />
                <rect x="20" y="50" width="120" height="6" fill="url(#chest-trim)" opacity=".7" />
              </g>
            </svg>
          </button>

          <div className="cs-item" aria-hidden="true">
            <span className="cs-medal">
              <span className="em">{chest?.emoji || '💎'}</span>
            </span>
          </div>

          <p className="cs-hint absolute inset-x-0 bottom-4 text-center text-sm text-text-muted">Toca el cofre para abrirlo</p>
        </div>

        {/* ---------------- Texto ---------------- */}
        <div className="relative z-[4] px-6 pb-7 flex flex-col items-center text-center gap-3.5 min-h-[17rem]">
          {rewardData?.isSimulation && (
            <p className="w-full flex items-start gap-2.5 text-left text-xs text-amber-200 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5">
              <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              Simulación de demostración: tus cristales, XP y racha reales no cambian.
            </p>
          )}

          {!revealed ? (
            <div className="flex flex-col items-center gap-2 pt-2">
              <span className="text-sm text-urgency-relaxed">
                {rewardData?.isSimulation ? 'Prueba de apertura de cofre' : `Bloque de ${studiedMinutes} min completado`}
              </span>
              <h3 className="text-2xl font-bold tracking-tight text-text-primary">Tu recompensa está lista</h3>
              <span className="mt-1 inline-flex items-center gap-1.5 text-sm text-text-secondary">
                <Flame className="w-4 h-4 text-orange-400" />
                Racha de sesión: {newComboCount}x ({comboMultiplierLabel})
              </span>
            </div>
          ) : (
            <>
              <div className="rv rv1 flex items-center gap-3 text-xs font-bold tracking-[0.25em] uppercase">
                <span className="w-9 h-px" style={{ background: 'linear-gradient(90deg, transparent, var(--c1))' }} />
                <span className="cs-rarity">{chest?.rarity}</span>
                <span className="w-9 h-px" style={{ background: 'linear-gradient(270deg, transparent, var(--c1))' }} />
              </div>
              <h3 className="rv rv1 text-2xl sm:text-3xl font-bold tracking-tight text-text-primary text-balance">{chest?.title}</h3>
              <p className="rv rv2 text-sm text-text-secondary max-w-sm">{chest?.message}</p>

              <div className="rv rv2 flex items-center gap-7 mt-1">
                <div className="flex flex-col items-center">
                  <span className="text-4xl font-bold tracking-tight tabular" style={{ textShadow: '0 0 24px color-mix(in srgb, var(--c1) 55%, transparent)' }}>
                    <span style={{ color: 'var(--c1)' }}>+</span>
                    {formatNumber(xpShown)}
                  </span>
                  <span className="text-xs font-semibold tracking-wider uppercase text-text-muted">XP</span>
                </div>
                <span className="w-px h-11 bg-border-strong" />
                <div className="flex flex-col items-center">
                  <span className="text-4xl font-bold tracking-tight tabular" style={{ textShadow: '0 0 24px color-mix(in srgb, var(--c1) 55%, transparent)' }}>
                    <span style={{ color: 'var(--c1)' }}>+</span>
                    {formatNumber(coinsShown)}
                  </span>
                  <span className="text-xs font-semibold tracking-wider uppercase text-text-muted">Cristales</span>
                </div>
              </div>

              {rewardData?.isSimulation ? (
                <p className="rv rv3 text-xs text-text-muted">Modo prueba: saldo y XP reales protegidos</p>
              ) : (
                /* Desglose del legacy: de dónde sale cada cristal */
                <dl className="rv rv3 w-full text-left text-[13px] rounded-xl border px-4 py-3 flex flex-col gap-1.5" style={{ borderColor: 'var(--flow-line)', background: 'rgba(255,255,255,0.025)' }}>
                  <div className="flex justify-between gap-3">
                    <dt style={{ color: 'var(--flow-fg-2)' }}>
                      Bloque de {studiedMinutes} min · combo {comboMultiplierLabel}
                    </dt>
                    <dd className="flow-num shrink-0">+{formatNumber(baseCoinsEarned)} 💎 · +{formatNumber(baseXpEarned)} XP</dd>
                  </div>
                  {(microTaskCoins > 0 || microTaskXp > 0) && (
                    <div className="flex justify-between gap-3 text-xs">
                      <dt style={{ color: 'var(--flow-fg-3)' }}>incluye micro-metas</dt>
                      <dd className="flow-num shrink-0" style={{ color: 'var(--flow-fg-3)' }}>
                        +{microTaskCoins} 💎 · +{microTaskXp} XP
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-3">
                    <dt style={{ color: 'var(--flow-fg-2)' }}>
                      Cofre <span style={{ color: 'var(--c1)' }}>{chest?.rarity}</span> (+{chestPct}% del bloque)
                    </dt>
                    <dd className="flow-num shrink-0">+{formatNumber(chest?.bonusCoins)} 💎 · +{formatNumber(chest?.bonusXp)} XP</dd>
                  </div>
                  {newlyUnlockedAchievements.length > 0 && (
                    <div className="flex justify-between gap-3">
                      <dt style={{ color: 'var(--flow-fg-2)' }}>
                        {newlyUnlockedAchievements.length === 1 ? 'Logro desbloqueado' : `${newlyUnlockedAchievements.length} logros desbloqueados`}
                      </dt>
                      <dd className="flow-num shrink-0">
                        +{formatNumber(newlyUnlockedAchievements.reduce((a, x) => a + (x.rewardCoins || 0), 0))} 💎 · +
                        {formatNumber(newlyUnlockedAchievements.reduce((a, x) => a + (x.rewardXp || 0), 0))} XP
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-3 pt-1.5 mt-0.5 border-t font-bold" style={{ borderColor: 'var(--flow-line)' }}>
                    <dt>Total · ≈ {(Math.round(studyHoursForCost(totalCoinsEarned) * 10) / 10).toLocaleString('es-ES')} h de estudio en cristales</dt>
                    <dd className="flow-num shrink-0" style={{ color: 'var(--flow-amber-soft)' }}>
                      +{formatNumber(totalCoinsEarned)} 💎 · +{formatNumber(totalXpEarned)} XP
                    </dd>
                  </div>
                </dl>
              )}

              {newlyUnlockedAchievements.length > 0 && (
                <ul className="rv rv3 w-full flex flex-col gap-1.5 text-left rounded-xl border border-urgency-relaxed/30 bg-urgency-relaxed/5 px-4 py-3">
                  <li className="flex items-center gap-1.5 text-xs font-semibold text-urgency-relaxed">
                    <Trophy className="w-3.5 h-3.5" /> Nuevo logro
                  </li>
                  {newlyUnlockedAchievements.map((ach) => (
                    <li key={ach.id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-text-primary">
                        {ach.icon} {ach.title}
                      </span>
                      <span className="text-xs text-amber-300 tabular shrink-0">
                        +{ach.rewardCoins} · +{ach.rewardXp} XP
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="rv rv4 w-full flex flex-col sm:flex-row gap-2.5 pt-2">
                <button type="button" onClick={onStartBreak} className="flow-btn flow-btn-primary flex-1 px-4 py-3 text-sm">
                  <Coffee className="w-4 h-4" />
                  {rewardData?.isSimulation ? 'Cerrar prueba y descansar' : 'Empezar descanso'}
                </button>
                <button type="button" onClick={onStartNextFocus} className="flow-btn flow-btn-ghost flex-1 px-4 py-3 text-sm">
                  <Play className="w-4 h-4" />
                  {rewardData?.isSimulation ? 'Empezar bloque real' : 'Otro bloque'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}

// Envoltorio para respetar el orden de hooks aunque el modal no esté visible
function useCountUpSafe(target, active, reduceMotion, duration = 900) {
  const v = useCountUp(target, active && !reduceMotion, duration);
  return reduceMotion && active ? target || 0 : v;
}
