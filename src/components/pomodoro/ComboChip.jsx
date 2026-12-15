import React from 'react';
import { Flame } from 'lucide-react';
import { COMBO_TIER_COLORS } from '../ui/tokens';

/** Pastilla del combo actual con el color de su nivel de racha */
export function ComboChip({ comboInfo, compact = false }) {
  const color = COMBO_TIER_COLORS[comboInfo.tier] || COMBO_TIER_COLORS.Base;
  const isMax = comboInfo.tier === 'Flow Divino';
  const isHot = comboInfo.multiplier >= 1.15;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${
        compact ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm'
      }`}
      style={
        isMax
          ? {
              color: '#e0e7ff',
              background: 'linear-gradient(90deg, #6366f133, #e879f933, #fcd34d33)',
              boxShadow: '0 0 22px #a78bfa66',
              border: '1px solid #a78bfa80',
            }
          : {
              color,
              background: `color-mix(in srgb, ${color} 12%, transparent)`,
              border: `1px solid color-mix(in srgb, ${color} 40%, transparent)`,
              boxShadow: isHot ? `0 0 16px color-mix(in srgb, ${color} 45%, transparent)` : undefined,
            }
      }
      title={`Multiplicador de combo: ${comboInfo.label}`}
    >
      <Flame className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      {comboInfo.label} {comboInfo.tier}
    </span>
  );
}
