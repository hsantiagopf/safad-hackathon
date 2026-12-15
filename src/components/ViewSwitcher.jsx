import React from 'react';
import { Clock, Compass, Flame, ChartNoAxesCombined } from 'lucide-react';
import { APP_VIEWS, resolveViewId } from './ui/tokens';

const ICONS = { hoy: Clock, materias: Compass, pomodoro: Flame, progreso: ChartNoAxesCombined };

/**
 * Selector de las 3 experiencias.
 * - variant="top": control segmentado dentro del Navbar (md en adelante).
 * - variant="bottom": barra de pestañas fija abajo (solo móvil).
 */
export function ViewSwitcher({ activeView: rawView, onChange, pomodoroActive = false, variant = 'top' }) {
  const activeView = resolveViewId(rawView);
  if (variant === 'bottom') {
    return (
      <nav
        aria-label="Secciones"
        className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-subtle bg-surface-card/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-4">
          {APP_VIEWS.map((view) => {
            const Icon = ICONS[view.id];
            const active = activeView === view.id;
            const flowLive = view.id === 'pomodoro' && pomodoroActive;
            return (
              <button
                key={view.id}
                type="button"
                data-tour={`nav-${view.id}`}
                onClick={() => onChange(view.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center gap-1 pt-2.5 pb-1 text-xs font-medium transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:bg-surface-subtle ${
                  active ? 'text-text-primary' : 'text-text-muted hover:text-text-secondary'
                }`}
              >
                <span className="relative">
                  <Icon
                    className={`w-5 h-5 transition-colors duration-200 ${
                      active ? (view.id === 'pomodoro' ? 'text-flow-from' : 'text-accent') : ''
                    }`}
                  />
                  {flowLive && (
                    <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-flow-from urgency-pulse [--u:var(--color-flow-from)]" />
                  )}
                </span>
                <span>{view.short}</span>
              </button>
            );
          })}
        </div>
      </nav>
    );
  }

  return (
    <nav aria-label="Secciones" className="hidden md:block">
      <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-card border border-subtle">
        {APP_VIEWS.map((view) => {
          const active = activeView === view.id;
          const isFlow = view.id === 'pomodoro';
          const flowLive = isFlow && pomodoroActive;
          return (
            <button
              key={view.id}
              type="button"
              data-tour={`nav-${view.id}`}
              onClick={() => onChange(view.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-2 px-2 lg:px-4 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                active
                  ? 'bg-surface-elevated text-text-primary shadow-[inset_0_0_0_1px_var(--color-border-strong)]'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {(active || flowLive) && (
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full ${
                    isFlow ? 'bg-flow-from' : 'bg-accent'
                  } ${flowLive ? 'urgency-pulse [--u:var(--color-flow-from)]' : ''}`}
                />
              )}
              {view.label}
              {flowLive && <span className="sr-only">(temporizador en marcha)</span>}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
