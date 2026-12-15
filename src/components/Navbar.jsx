import React, { useState, useEffect, useRef } from 'react';
import {Account} from './Account';
import {enabled} from './cloudApi.mjs';
import { Menu, X, Plus, Download, Upload, RotateCcw, Trash2, Bell, BellRing, Hourglass, History, HardDrive, Play } from 'lucide-react';
import { HEALTH_DOT } from './BackupPanel';
import { FocusAudioControl } from './FocusAudioControl';
import { PomodoroAlertToggle } from './PomodoroAlertToggle';
import { ViewSwitcher } from './ViewSwitcher';
import { useLiveTime } from '../utils/time';

const timeFormatter = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
const dateFormatter = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Navbar v3: logo · selector de vistas · hora actual · un único menú.
 * Todo lo secundario (nuevo examen, ambiente sonoro, alertas, backup, datos)
 * vive dentro del menú.
 */
export function Navbar({
  onOpenNewExamModal,
  onExportData,
  onImportData,
  onLoadSamples,
  onRequestDeleteAllData,
  totalExams,
  activeExamsCount,
  activeView = 'countdowns',
  onChangeView,
  pomodoroActive = false,
  exportLabel = 'Exportar backup (.json)',
  onOpenRestorePoints,
  backupHealth,
  onOpenBackupPanel,
  onReplayTour,
}) {
  const needsAttention = backupHealth && (backupHealth.level === 'amber' || backupHealth.level === 'red');
  const now = useLiveTime(1000);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationStatus, setNotificationStatus] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const menuRef = useRef(null);
  const triggerRef = useRef(null);

  // Cerrar con Escape y al hacer clic fuera
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onPointer = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target) && !triggerRef.current?.contains(e.target)) {
        // No cerrar si el clic ocurre dentro del panel de audio (se monta dentro del menú)
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [menuOpen]);

  const handleRequestNotifications = async () => {
    if (!('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotificationStatus(perm);
      if (perm === 'granted') {
        new Notification('Notificaciones activadas', {
          body: 'Te avisaremos cuando se acerque la fecha de tus exámenes.',
          icon: 'favicon.ico',
        });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const changeView = (view) => {
    if (onChangeView) onChangeView(view);
  };

  const close = () => setMenuOpen(false);

  const itemClass =
    'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-left text-text-primary hover:bg-surface-subtle transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:bg-surface-subtle';

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-subtle bg-surface-base/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center gap-2 lg:gap-4">
          {/* Logo */}
          <button
            type="button"
            onClick={() => changeView('hoy')}
            className="flex items-center gap-2.5 shrink-0 rounded-lg cursor-pointer transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
            aria-label="Safad, ir a Hoy"
          >
            <span className="w-8 h-8 rounded-[10px] bg-accent flex items-center justify-center shadow-[0_0_18px_rgba(99,102,241,0.35)]">
              <Hourglass className="w-4 h-4 text-white" strokeWidth={2.4} />
            </span>
            <span className="hidden sm:block text-[15px] font-bold tracking-tight text-text-primary">
              Safad
            </span>
          </button>

          {/* Selector de vistas (escritorio) */}
          <div className="flex-1 flex justify-center">
            <ViewSwitcher activeView={activeView} onChange={changeView} pomodoroActive={pomodoroActive} variant="top" />
          </div>

          {/* Hora actual */}
          {enabled && <span data-tour="account" className="flex shrink-0"><Account running={pomodoroActive}/></span>}
          <div className={enabled?'hidden xl:flex items-baseline gap-2 shrink-0':'flex items-baseline gap-2 shrink-0'} aria-label={`Hora actual ${timeFormatter.format(now)}`}>
            <span className="font-digits text-[15px] font-semibold text-text-primary">{timeFormatter.format(now)}</span>
            <span className="hidden lg:inline-block text-xs text-text-muted first-letter:uppercase">{dateFormatter.format(now)}</span>
          </div>

          {/* Menú único */}
          <div className="relative shrink-0">
            <button
              ref={triggerRef}
              type="button"
              data-tour="nav-menu"
              onClick={() => setMenuOpen((v) => !v)}
              title="Opciones de copia de seguridad y datos"
              aria-label="Abrir menú de opciones"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className={`relative w-9 h-9 rounded-lg border flex items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
                menuOpen
                  ? 'bg-surface-elevated border-border-strong text-text-primary'
                  : 'border-subtle text-text-secondary hover:text-text-primary hover:bg-surface-card'
              }`}
            >
              {menuOpen ? <X className="w-[18px] h-[18px]" /> : <Menu className="w-[18px] h-[18px]" />}
              {needsAttention && (
                <span
                  data-testid="backup-dot"
                  title={backupHealth.label}
                  className={'absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full ' + HEALTH_DOT[backupHealth.level]}
                />
              )}
            </button>

            {menuOpen && (
              <div
                ref={menuRef}
                role="menu"
                aria-label="Opciones"
                className="absolute right-0 mt-2 w-[min(19rem,calc(100vw-2rem))] rounded-xl bg-surface-elevated border border-border-strong p-1.5 shadow-elevated z-50 pop-in"
              >
                <div className="px-3 pt-2 pb-1.5 flex items-baseline justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">Exámenes</span>
                  <span className="text-xs text-text-muted tabular">
                    {activeExamsCount} {activeExamsCount === 1 ? 'pendiente' : 'pendientes'} · {totalExams} en total
                  </span>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close();
                    onOpenNewExamModal();
                  }}
                  className={itemClass + ' focus-visible:ring-0'}
                >
                  <Plus className="w-4 h-4 text-accent shrink-0" />
                  <span className="flex-1">Nuevo examen</span>
                </button>

                <div className="my-1.5 border-t border-subtle" />

                <div className="px-3 pt-1.5 pb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Ambiente de estudio
                </div>
                <div className="px-2 pb-2 flex items-center justify-between gap-2">
                  <PomodoroAlertToggle />
                  <FocusAudioControl />
                </div>
                {notificationStatus !== 'unsupported' && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={notificationStatus === 'granted'}
                    onClick={handleRequestNotifications}
                    className={itemClass + ' disabled:cursor-default disabled:hover:bg-transparent focus-visible:ring-0'}
                  >
                    {notificationStatus === 'granted' ? (
                      <BellRing className="w-4 h-4 text-urgency-relaxed shrink-0" />
                    ) : (
                      <Bell className="w-4 h-4 text-text-secondary shrink-0" />
                    )}
                    <span className="flex-1">
                      {notificationStatus === 'granted' ? 'Notificaciones activadas' : 'Activar notificaciones'}
                    </span>
                  </button>
                )}

                <div className="my-1.5 border-t border-subtle" />

                <div className="px-3 pt-1.5 pb-1 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Backup (Exámenes + Pomodoro)
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportData();
                    close();
                  }}
                  className={itemClass + ' focus-visible:ring-0'}
                >
                  <Download className="w-4 h-4 text-text-secondary shrink-0" />
                  <span className="flex-1">{exportLabel}</span>
                </button>
                <label role="menuitem" className={itemClass + ' focus-within:bg-surface-subtle'}>
                  <Upload className="w-4 h-4 text-text-secondary shrink-0" />
                  <span className="flex-1">Importar backup</span>
                  <input
                    type="file"
                    accept=".json,.gz,.ndjson,application/json,application/gzip"
                    className="sr-only"
                    onChange={(e) => {
                      onImportData(e);
                      close();
                    }}
                  />
                </label>
                {onOpenBackupPanel && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      onOpenBackupPanel();
                    }}
                    className={itemClass + ' focus-visible:ring-0'}
                  >
                    <HardDrive className="w-4 h-4 text-text-secondary shrink-0" />
                    <span className="flex-1">Respaldo en disco</span>
                    {backupHealth && (
                      <span
                        title={backupHealth.label}
                        className={'w-2 h-2 rounded-full shrink-0 ' + HEALTH_DOT[backupHealth.level]}
                      />
                    )}
                  </button>
                )}
                {onOpenRestorePoints && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      onOpenRestorePoints();
                    }}
                    className={itemClass + ' focus-visible:ring-0'}
                  >
                    <History className="w-4 h-4 text-text-secondary shrink-0" />
                    <span className="flex-1">Puntos de restauración</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close();
                    if (window.confirm('¿Añadir los exámenes de ejemplo? Se suman a los tuyos para probar la aplicación: no se borra nada. Podrás eliminarlos uno a uno.')) {
                      onLoadSamples();
                    }
                  }}
                  className={itemClass + ' focus-visible:ring-0'}
                >
                  <RotateCcw className="w-4 h-4 text-text-secondary shrink-0" />
                  <span className="flex-1">Cargar exámenes de ejemplo</span>
                </button>
                {onReplayTour && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      onReplayTour();
                    }}
                    className={itemClass + ' focus-visible:ring-0'}
                  >
                    <Play className="w-4 h-4 text-accent shrink-0" />
                    <span className="flex-1">Ver tour guiado</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close();
                    if (onRequestDeleteAllData) onRequestDeleteAllData();
                  }}
                  className={itemClass + ' text-urgency-critical hover:bg-urgency-critical/10 focus-visible:ring-0'}
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span className="flex-1">Eliminar todos los datos…</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Barra de pestañas inferior (móvil). Fuera del header: su backdrop-filter rompería position: fixed */}
      <ViewSwitcher activeView={activeView} onChange={changeView} pomodoroActive={pomodoroActive} variant="bottom" />
    </>
  );
}
