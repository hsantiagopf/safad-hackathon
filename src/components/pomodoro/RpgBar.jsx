import React from 'react';
import { Gem, Flame, CalendarCheck, Target } from 'lucide-react';
import { REWARD_ECONOMY } from '../../utils/pomodoro';
import { formatNumber, COMBO_TIER_COLORS } from '../ui/tokens';
function RankShield() {
  return (
    <svg viewBox="0 0 60 66" width="56" height="62" className="rank-shield" aria-hidden="true">
      <defs>
        <linearGradient id="jade" x1="0" y1="0" x2=".65" y2="1">
          <stop stopColor="#a1ffde" />
          <stop offset=".48" stopColor="#34d9bf" />
          <stop offset="1" stopColor="#17756c" />
        </linearGradient>
        <linearGradient id="core" x1=".2" y1="0" x2=".8" y2="1">
          <stop stopColor="#1a776e" />
          <stop offset=".7" stopColor="#0a383b" />
          <stop offset="1" stopColor="#12564a" />
        </linearGradient>
      </defs>
      <path
        d="M30 3 Q43 10 55 12 L53 36 Q50 50 30 62 Q10 50 7 36 L5 12Q17 10 30 3Z"
        fill="url(#jade)"
        stroke="#82f1ca"
        strokeWidth=".6"
      />
      <path
        d="M30 8 Q40 14 50 15 L48 35 Q45 47 30 56 Q15 47 12 35 L10 15 Q20 14 30 8Z"
        fill="url(#core)"
        stroke="#0c534c"
        strokeWidth="2"
      />
      <path d="M30 9L30 55Q45 46 47 35L49 16Q40 14 30 9" fill="#041a2c" opacity=".27" />
      <path d="M30 15 L34 25 L43 28 L34 32 L30 43 L26 32 L17 28 L26 25Z" fill="#baffee" />
      <path d="M30 15L30 43L34 32L43 28L34 25Z" fill="#44e0bb" />
      <path d="M18 38 L30 48 L42 38" stroke="#78ebc6" strokeWidth="1.6" fill="none" />
    </svg>
  );
}
export function RpgBar({ ctx }) {
  const {
    levelInfo,
    comboInfo,
    artifactBonuses,
    dailyGoalPct,
    pomodoro: { rewards, setDailyGoalMinutes },
    onGoTab,
  } = ctx;
  const goal = rewards.dailyGoalMinutes || 90;
  const passiveBonus = Math.min(REWARD_ECONOMY.ARTIFACT_COIN_BONUS_CAP_PCT, artifactBonuses.coinsBonusPct || 0);
  const stats = [
    [
      Gem,
      'Cristales',
      formatNumber(rewards.coins),
      passiveBonus ? 'Bono pasivo +' + passiveBonus + '%' : '≈ 100 por hora',
      '#f8cc59',
      'collection',
    ],
    [
      Flame,
      'Combo',
      comboInfo.label.replace(' MAX', ''),
      comboInfo.tier + ' · ' + rewards.currentCombo + ' bloque' + (rewards.currentCombo === 1 ? '' : 's'),
      COMBO_TIER_COLORS[comboInfo.tier] || '#b9c4db',
      'progress',
    ],
    [
      CalendarCheck,
      'Racha',
      rewards.dailyStreak + ' día' + (rewards.dailyStreak === 1 ? '' : 's'),
      rewards.totalBlocksCompleted +
        (rewards.totalBlocksCompleted === 1 ? ' bloque en total' : ' bloques en total'),
      '#fd8095',
      'progress',
    ],
  ];
  return (
    <section className="ribbon" aria-label="Tu progreso">
      <button
        className="rank"
        onClick={() => onGoTab('progress')}
        title={
          levelInfo.isMaxLevel
            ? 'Rango máximo'
            : 'Siguiente rango · ' + levelInfo.nextLevelTitle + ' · ' + levelInfo.xpNeededForNext + ' XP'
        }
      >
        {levelInfo.level === 4 ? <RankShield /> : <span className="emblem">{levelInfo.icon}</span>}
        <span className="rankinfo">
          <span className="eyebrow">Nivel {levelInfo.level}</span>
          <b>{levelInfo.title}</b>
          <span className="xp">
            <i className="meter">
              <i style={{ width: levelInfo.progressPct + '%' }} />
            </i>
            <small title={levelInfo.nextLevelTitle}>
              {levelInfo.isMaxLevel ? 'Máximo' : levelInfo.xpNeededForNext + ' XP para subir'}
            </small>
          </span>
        </span>
      </button>
      {stats.map(([Icon, name, value, note, color, to]) => (
        <button
          key={name}
          className="metric"
          title={note}
          aria-label={name + ' ' + value + ' · ' + note}
          style={{ '--accent': color }}
          onClick={() => onGoTab(to)}
        >
          <i>
            <Icon size={19} />
          </i>
          <span>
            <small>{name}</small>
            <b>{value}</b>
          </span>
        </button>
      ))}
      <div className="daily-goal" style={{ '--accent': '#61e6be' }}>
        <label>
          <Target size={17} />
          Meta diaria
          <select
            id="flow-daily-goal"
            aria-label="Cambiar meta diaria"
            value={goal}
            onChange={(e) => setDailyGoalMinutes(+e.target.value)}
          >
            {[45, 60, 90, 120, 180, 240].map((n) => (
              <option key={n} value={n}>
                {n} min
              </option>
            ))}
          </select>
        </label>
        <div>
          <b>
            {rewards.todayMinutes || 0}
            <small> / {goal} min</small>
          </b>
          <span>{dailyGoalPct}%</span>
        </div>
        <i className="meter">
          <i style={{ width: dailyGoalPct + '%' }} />
        </i>
      </div>
    </section>
  );
}
