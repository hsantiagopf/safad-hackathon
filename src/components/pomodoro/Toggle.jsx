import React from 'react';

export function Toggle({ checked, onChange, label, description, id }) {
  return (
    <label htmlFor={id} className="flex items-start justify-between gap-4 py-3.5 border-t cursor-pointer" style={{ borderColor: 'var(--flow-line)' }}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        {description && (
          <span className="block mt-0.5 text-xs leading-relaxed" style={{ color: 'var(--flow-fg-3)' }}>
            {description}
          </span>
        )}
      </span>
      <span className="relative shrink-0 mt-0.5">
        <input id={id} type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
        <span className="block w-10 h-6 rounded-full bg-white/10 transition-colors duration-200 peer-checked:bg-indigo-500 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-300" />
        <span className="absolute top-1 left-1 w-4 h-4 rounded-full bg-slate-400 transition-transform duration-200 peer-checked:translate-x-4 peer-checked:bg-white" />
      </span>
    </label>
  );
}
