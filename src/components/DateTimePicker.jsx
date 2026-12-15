import React, { useState, useEffect, useRef } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  Check,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import {
  formatToLocalISO,
  parseDateTimeSafe,
  formatDisplayDate,
} from '../utils/time';

export { formatToLocalISO, parseDateTimeSafe, formatDisplayDate };

const SPANISH_MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const SPANISH_WEEKDAYS = [
  { short: 'Lu', full: 'Lunes' },
  { short: 'Ma', full: 'Martes' },
  { short: 'Mi', full: 'Miércoles' },
  { short: 'Ju', full: 'Jueves' },
  { short: 'Vi', full: 'Viernes' },
  { short: 'Sá', full: 'Sábado' },
  { short: 'Do', full: 'Domingo' },
];

const COMMON_EXAM_TIMES = [
  '07:00',
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '14:00',
  '16:00',
  '18:00',
  '20:00',
];

const COMMON_MINUTES = [0, 15, 30, 45];

export function DateTimePicker({
  value,
  onChange,
  id,
  placeholder = 'Seleccionar fecha y hora...',
  required = false,
  className = '',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [activeTab, setActiveTab] = useState('date'); // 'date' | 'time'

  const containerRef = useRef(null);
  const closeTimerRef = useRef(null);

  // Parsear fecha actual seleccionada
  const selected = parseDateTimeSafe(value);

  // Estados de vista del calendario (mes y año que se están explorando)
  const [viewYear, setViewYear] = useState(selected.year);
  const [viewMonth, setViewMonth] = useState(selected.month);

  // Sincronizar la vista con el valor cuando cambie externamente (ej. al usar atajos +1 Día)
  useEffect(() => {
    if (value) {
      const parsed = parseDateTimeSafe(value);
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [value]);

  // Aislamiento de limpieza de temporizadores según regla de verificación en runtime
  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  // Cierre suave con transición de salida
  const handleClose = () => {
    if (!isOpen || isClosing) return;
    setIsClosing(true);
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
    }, 180);
  };

  const handleToggle = () => {
    if (isOpen) {
      handleClose();
    } else {
      setIsClosing(false);
      setIsOpen(true);
      setActiveTab('date');
    }
  };

  // Detección de clics exteriores y tecla Escape para cerrar
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };

    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        handleClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen, isClosing]);

  // Navegación de mes
  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handlePrevYear = () => {
    setViewYear((y) => y - 1);
  };

  const handleNextYear = () => {
    setViewYear((y) => y + 1);
  };

  // Salto rápido a Hoy
  const handleJumpToToday = () => {
    const today = new Date();
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    const newStr = formatToLocalISO(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      selected.hour,
      selected.minute
    );
    onChange(newStr);
  };

  // Selección de día en la cuadrícula
  const handleSelectDay = (cellYear, cellMonth, cellDay) => {
    const newStr = formatToLocalISO(
      cellYear,
      cellMonth,
      cellDay,
      selected.hour,
      selected.minute
    );
    onChange(newStr);
    setViewYear(cellYear);
    setViewMonth(cellMonth);
  };

  // Selección o ajuste de hora
  const handleSetTime = (newHour, newMinute) => {
    const h = Math.max(0, Math.min(23, Number(newHour) || 0));
    const m = Math.max(0, Math.min(59, Number(newMinute) || 0));
    const newStr = formatToLocalISO(
      selected.year,
      selected.month,
      selected.day,
      h,
      m
    );
    onChange(newStr);
  };

  const handleHourStep = (delta) => {
    let nextH = selected.hour + delta;
    if (nextH > 23) nextH = 0;
    if (nextH < 0) nextH = 23;
    handleSetTime(nextH, selected.minute);
  };

  const handleMinuteStep = (delta) => {
    let nextM = selected.minute + delta;
    if (nextM > 59) nextM = 0;
    if (nextM < 0) nextM = 55;
    handleSetTime(selected.hour, nextM);
  };

  // Atajos rápidos relativos
  const handleQuickAddDays = (days) => {
    const base = new Date(selected.year, selected.month, selected.day, selected.hour, selected.minute);
    base.setDate(base.getDate() + days);
    const newStr = formatToLocalISO(
      base.getFullYear(),
      base.getMonth(),
      base.getDate(),
      selected.hour,
      selected.minute
    );
    onChange(newStr);
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());
  };

  // Generación de la cuadrícula de 42 días (6 filas x 7 columnas)
  const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
  const startDayOffset = (firstDayOfMonth.getDay() + 6) % 7; // Lunes = 0, Domingo = 6
  const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const calendarDays = [];

  // 1. Días del mes anterior
  for (let i = startDayOffset - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i;
    const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
    const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    calendarDays.push({
      day,
      month: prevMonth,
      year: prevYear,
      isCurrentMonth: false,
    });
  }

  // 2. Días del mes actual
  for (let d = 1; d <= daysInCurrentMonth; d++) {
    calendarDays.push({
      day: d,
      month: viewMonth,
      year: viewYear,
      isCurrentMonth: true,
    });
  }

  // 3. Días del próximo mes hasta completar 42 celdas
  const remainingCells = 42 - calendarDays.length;
  for (let d = 1; d <= remainingCells; d++) {
    const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
    const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    calendarDays.push({
      day: d,
      month: nextMonth,
      year: nextYear,
      isCurrentMonth: false,
    });
  }

  const now = new Date();
  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth();
  const todayDay = now.getDate();

  const pad = (n) => String(n).padStart(2, '0');
  const formattedTime = `${pad(selected.hour)}:${pad(selected.minute)}`;
  const displayDateStr = formatDisplayDate(selected.year, selected.month, selected.day);

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {/* Input nativo oculto para validación accesible */}
      <input
        type="text"
        id={id}
        name="targetDate"
        value={value || ''}
        readOnly
        required={required}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />

      {/* Gatillo visual ergonómico */}
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Abrir selector de fecha y hora"
        data-testid="datetime-picker-trigger"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={`w-full px-4 py-2.5 rounded-xl bg-surface-base border border-subtle text-text-primary flex items-center justify-between text-sm transition cursor-pointer text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70 ${
          isOpen
            ? 'border-indigo-500/60 bg-surface-subtle'
            : 'hover:border-border-strong'
        }`}
      >
        <div className="flex items-center gap-3 truncate min-w-0">
          <div className="p-1.5 rounded-lg bg-accent-soft text-accent shrink-0">
            <CalendarIcon className="w-4 h-4" />
          </div>

          {value ? (
            <div className="flex items-center gap-2 truncate text-white">
              <span className="font-semibold text-slate-100 capitalize truncate">
                {displayDateStr}
              </span>
              <span className="text-slate-500 shrink-0">•</span>
              <span className="font-digits font-semibold text-sm text-indigo-200 shrink-0">
                {formattedTime}
              </span>
            </div>
          ) : (
            <span className="text-slate-500 text-sm truncate">{placeholder}</span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 text-slate-400 pl-2">
          <span className="text-xs font-medium hidden sm:inline text-slate-400">
            {isOpen ? 'Ocultar' : 'Modificar'}
          </span>
          {isOpen ? (
            <ChevronUp className="w-4 h-4 text-indigo-400 transition-transform" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-slate-200 transition-colors" />
          )}
        </div>
      </button>

      {/* 
        PANEL INTEGRADO EN EL FLUJO (EXPANDIBLE IN-FLOW)
        100% OPACO (#0b101b / surface-base) — CERO SANGRADO DE TEXTO
        Cumple estrictamente con las recomendaciones de Nielsen Norman Group y Shadcn/UI:
        - Se expande de forma natural dentro del formulario sin flotar sobre otros campos ni tapar "Aula" o "Ponderación".
        - Pestañas ergonómicas Fecha / Hora para touch targets amplios (>= 40px) sin compresión visual.
        - Steppers de ancho fijo con tolerancia que no rompen el contenedor ni desbordan botones.
      */}
      {isOpen && (
        <div
          role="dialog"
          data-testid="datetime-picker-dialog"
          aria-label="Selector de fecha y hora"
          className={`relative w-full mt-2.5 rounded-2xl p-4 sm:p-5 border border-border-strong bg-surface-card text-text-primary ${
            isClosing
              ? 'opacity-0 transition-opacity duration-200'
              : 'enter'
          }`}
        >
          {/* PESTAÑAS SEGMENTADAS DE NAVEGACIÓN RÁPIDA (FECHA / HORA) */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-base rounded-xl border border-subtle mb-4 select-none">
            <button
              type="button"
              onClick={() => setActiveTab('date')}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'date'
                  ? 'bg-indigo-600 text-white '
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Fecha</span>
              <span className="text-xs font-medium opacity-75 tabular truncate">
                {selected.day} {SPANISH_MONTHS[selected.month]?.slice(0, 3)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('time')}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'time'
                  ? 'bg-indigo-600 text-white '
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Hora</span>
              <span className="text-xs font-digits font-semibold opacity-75">
                {formattedTime}
              </span>
            </button>
          </div>

          {/* VISTA 1: CALENDARIO MENSUAL ERGONÓMICO */}
          {activeTab === 'date' && (
            <div className="space-y-3">
              {/* Barra de Navegación de Mes y Año */}
              <div className="flex items-center justify-between gap-1 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handlePrevYear}
                    title="Año anterior"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    title="Mes anterior"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-center font-bold text-sm sm:text-base text-white capitalize select-none">
                  {SPANISH_MONTHS[viewMonth]} {viewYear}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    title="Mes siguiente"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextYear}
                    title="Año siguiente"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Encabezado de Días de la Semana */}
              <div className="grid grid-cols-7 gap-1 text-center select-none">
                {SPANISH_WEEKDAYS.map((wd) => (
                  <div
                    key={wd.short}
                    title={wd.full}
                    className="text-xs font-bold text-slate-400 uppercase tracking-wider py-1 select-none"
                  >
                    {wd.short}
                  </div>
                ))}
              </div>

              {/* Cuadrícula de 42 Celdas (Touch targets geométricos centrados, formato cuadrado/círculo) */}
              <div className="grid grid-cols-7 gap-1 select-none">
                {calendarDays.map((cell, idx) => {
                  const isSelected =
                    cell.day === selected.day &&
                    cell.month === selected.month &&
                    cell.year === selected.year;

                  const isToday =
                    cell.day === todayDay &&
                    cell.month === todayMonth &&
                    cell.year === todayYear;

                  let cellBtnClass =
                    'w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex flex-col items-center justify-center text-xs font-semibold transition cursor-pointer relative ';

                  if (isSelected) {
                    // Estado seleccionado de alto contraste, nítido y acotado (no distorsiona dimensiones)
                    cellBtnClass +=
                      'bg-indigo-600 text-white font-bold shadow-md  ring-2 ring-indigo-400 z-10';
                  } else if (isToday) {
                    // Estado "Hoy": según directriz de NN/G, indicador discreto sin competir con la selección
                    cellBtnClass +=
                      'text-indigo-300 font-bold hover:bg-indigo-500/15';
                  } else if (cell.isCurrentMonth) {
                    cellBtnClass += 'text-slate-200 hover:bg-slate-800 hover:text-white';
                  } else {
                    cellBtnClass += 'text-slate-600 hover:bg-slate-800/40 hover:text-slate-400';
                  }

                  return (
                    <div
                      key={`day-${cell.year}-${cell.month}-${cell.day}-${idx}`}
                      className="flex items-center justify-center py-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectDay(cell.year, cell.month, cell.day)}
                        className={cellBtnClass}
                      >
                        <span>{cell.day}</span>
                        {isToday && !isSelected && (
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 -mt-0.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Atajos de salto rápido de días */}
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={handleJumpToToday}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold text-indigo-300 hover:text-white bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/25 transition cursor-pointer flex items-center gap-1.5"
                >
                  <Sparkles className="w-3 h-3 text-indigo-400" />
                  Ir a Hoy
                </button>

                <div className="flex items-center gap-1">
                  {[
                    { label: '+1d', days: 1 },
                    { label: '+3d', days: 3 },
                    { label: '+1 sem', days: 7 },
                    { label: '+1 mes', days: 30 },
                  ].map((preset) => (
                    <button
                      type="button"
                      key={preset.label}
                      onClick={() => handleQuickAddDays(preset.days)}
                      className="px-2 py-0.5 rounded-md text-xs font-medium bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/80 transition cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* VISTA 2: SELECTOR HORARIO ESPACIOSO Y DE ALTA PRECISIÓN */}
          {activeTab === 'time' && (
            <div className="space-y-4">
              {/* Display de Hora Central con Steppers que NO colapsan */}
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col items-center">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Hora del Examen
                </span>

                <div className="flex items-center justify-center gap-4">
                  {/* Selector Horas */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleHourStep(-1)}
                      className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-bold text-base transition cursor-pointer border border-slate-700 active:scale-95"
                      title="Restar 1 hora"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min="0"
                      max="23"
                      value={pad(selected.hour)}
                      onChange={(e) => handleSetTime(e.target.value, selected.minute)}
                      className="w-14 h-10 text-center font-digits font-semibold text-xl bg-surface-base border border-subtle text-text-primary rounded-xl focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleHourStep(1)}
                      className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-bold text-base transition cursor-pointer border border-slate-700 active:scale-95"
                      title="Sumar 1 hora"
                    >
                      +
                    </button>
                  </div>

                  <span className="text-2xl font-black text-slate-500 pb-1">:</span>

                  {/* Selector Minutos */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleMinuteStep(-5)}
                      className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-bold text-base transition cursor-pointer border border-slate-700 active:scale-95"
                      title="Restar 5 minutos"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min="0"
                      max="59"
                      step="5"
                      value={pad(selected.minute)}
                      onChange={(e) => handleSetTime(selected.hour, e.target.value)}
                      className="w-14 h-10 text-center font-digits font-semibold text-xl bg-surface-base border border-subtle text-text-primary rounded-xl focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleMinuteStep(5)}
                      className="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-bold text-base transition cursor-pointer border border-slate-700 active:scale-95"
                      title="Sumar 5 minutos"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Minutos Rápidos (Píldoras) */}
                <div className="flex items-center gap-2 mt-3 pt-2.5 border-t border-slate-800/80 w-full justify-center">
                  <span className="text-xs text-slate-400 font-medium">Minutos:</span>
                  <div className="flex items-center gap-1.5">
                    {COMMON_MINUTES.map((m) => (
                      <button
                        type="button"
                        key={`min-${m}`}
                        onClick={() => handleSetTime(selected.hour, m)}
                        className={`px-2.5 py-1 rounded-lg text-xs tabular font-semibold border transition cursor-pointer ${
                          selected.minute === m
                            ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                            : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                        }`}
                      >
                        :{pad(m)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Matriz de Horarios de Examen Habituales */}
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-2">
                  Horarios Habituales de Examen:
                </span>
                <div className="grid grid-cols-5 gap-1.5">
                  {COMMON_EXAM_TIMES.map((timeStr) => {
                    const [hStr, mStr] = timeStr.split(':');
                    const hNum = parseInt(hStr, 10);
                    const mNum = parseInt(mStr, 10);
                    const isTimeActive = selected.hour === hNum && selected.minute === mNum;

                    return (
                      <button
                        type="button"
                        key={timeStr}
                        onClick={() => handleSetTime(hNum, mNum)}
                        className={`py-1.5 px-1 rounded-xl text-xs tabular font-semibold border text-center transition cursor-pointer ${
                          isTimeActive
                            ? 'bg-indigo-600 text-white border-indigo-500 '
                            : 'bg-slate-950/80 hover:bg-slate-800 text-slate-300 border-slate-800 hover:text-white'
                        }`}
                      >
                        {timeStr}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* BARRA INFERIOR DE CONFIRMACIÓN */}
          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between gap-3 select-none">
            <div className="flex items-center gap-2 truncate text-xs text-slate-300">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">
                <span className="font-semibold text-white capitalize">{displayDateStr}</span> a las{' '}
                <span className="font-digits font-semibold text-indigo-200">{formattedTime}</span>
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeTab === 'date' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('time')}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer flex items-center gap-1"
                >
                  <span>Hora</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition shadow-lg  cursor-pointer"
              >
                Listo
              </button>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
