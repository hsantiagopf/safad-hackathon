import { useState, useEffect } from 'react';

/**
 * Hook para actualizar la hora actual en tiempo real de forma local
 * Evita re-renderizados globales innecesarios en componentes padre
 */
export function useLiveTime(intervalMs = 1000, enabled = true) {
  const [time, setTime] = useState(() => new Date());

  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => {
      setTime(new Date());
    }, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, enabled]);

  return time;
}

// Formateadores reutilizables de fecha/hora para evitar instanciaciones repetitivas
const spanishShortFormatter = new Intl.DateTimeFormat('es-ES', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const spanishFullFormatter = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * Utilidades para cálculo de tiempo, cuentas atrás y exportación de calendarios
 */

/**
 * Convierte componentes de fecha local a cadena YYYY-MM-DDTHH:mm
 */
export function formatToLocalISO(year, month, day, hour, minute) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${year}-${pad(month + 1)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
}

/**
 * Parsea con seguridad cualquier fecha ISO o local string en componentes locales
 */
export function parseDateTimeSafe(val) {
  let d;
  if (!val) {
    d = new Date();
    d.setDate(d.getDate() + 7);
    d.setHours(9, 0, 0, 0);
  } else {
    d = new Date(val);
    if (isNaN(d.getTime())) {
      d = new Date();
      d.setDate(d.getDate() + 7);
      d.setHours(9, 0, 0, 0);
    }
  }

  return {
    year: d.getFullYear(),
    month: d.getMonth(),
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
    dateObj: d,
  };
}

/**
 * Formatea para display legible en español
 */
export function formatDisplayDate(year, month, day) {
  const d = new Date(year, month, day);
  const weekday = d.toLocaleDateString('es-ES', { weekday: 'short' });
  const monthName = d.toLocaleDateString('es-ES', { month: 'short' });
  return `${weekday}, ${day} ${monthName} ${year}`;
}

export function calculateCountdown(targetDateStr, now = new Date()) {
  const target = new Date(targetDateStr);
  const diffMs = target.getTime() - now.getTime();

  if (isNaN(diffMs)) {
    return {
      isPast: true,
      totalSeconds: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      formattedText: 'Fecha inválida',
    };
  }

  if (diffMs <= 0) {
    const pastMs = Math.abs(diffMs);
    const pastSeconds = Math.floor(pastMs / 1000);
    const pastMinutes = Math.floor(pastSeconds / 60);
    const pastHours = Math.floor(pastMinutes / 60);
    const pastDays = Math.floor(pastHours / 24);

    return {
      isPast: true,
      totalSeconds: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      pastDays,
      pastHours: pastHours % 24,
      pastMinutes: pastMinutes % 60,
      formattedText: '¡El examen ya comenzó o ha finalizado!',
    };
  }

  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    isPast: false,
    totalSeconds,
    days,
    hours,
    minutes,
    seconds,
    formattedText: `${days}d ${hours}h ${minutes}m ${seconds}s`,
  };
}

export function getUrgencyLevel(targetDateStr, now = new Date()) {
  const target = new Date(targetDateStr);
  const diffHours = (target.getTime() - now.getTime()) / (1000 * 3600);

  if (diffHours <= 0) {
    return {
      level: 'past',
      label: 'Finalizado',
      color: 'bg-slate-800 text-slate-400 border-slate-700',
      badgeClass: 'bg-slate-800/80 text-slate-400 border-slate-700',
      pulse: false,
    };
  }
  if (diffHours <= 24) {
    return {
      level: 'critical',
      label: '¡Urgente! Menos de 24h',
      color: 'bg-red-500/20 text-red-300 border-red-500/40',
      badgeClass: 'bg-red-500/15 text-red-300 border-red-500/40',
      pulse: true,
    };
  }
  if (diffHours <= 72) {
    return {
      level: 'warning',
      label: 'Próximo: Menos de 3 días',
      color: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
      pulse: false,
    };
  }
  if (diffHours <= 168) {
    return {
      level: 'soon',
      label: 'Esta semana',
      color: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
      badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
      pulse: false,
    };
  }
  return {
    level: 'relaxed',
    label: 'Con tiempo',
    color: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    pulse: false,
  };
}

export function formatDateTimeSpanish(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '';

  return spanishShortFormatter.format(date);
}

export function formatDateTimeFullSpanish(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '';

  return spanishFullFormatter.format(date);
}

export function calculateTimeProgress(createdAtStr, targetDateStr, now = new Date()) {
  const start = new Date(createdAtStr).getTime();
  const end = new Date(targetDateStr).getTime();
  const current = now.getTime();

  if (isNaN(start) || isNaN(end) || end <= start) {
    return 0;
  }

  if (current >= end) return 100;
  if (current <= start) return 0;

  const progress = ((current - start) / (end - start)) * 100;
  return Math.min(100, Math.max(0, Math.round(progress)));
}

/**
 * Genera y descarga un archivo .ics para agregar a Google Calendar / Apple Calendar
 */
export function downloadIcsCalendar(exam) {
  const startDate = new Date(exam.targetDate);
  // Asumimos 2 horas de duración del examen por defecto
  const endDate = new Date(startDate.getTime() + 2 * 60 * 60 * 1000);

  const formatDateIcs = (d) => {
    return d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  };

  const topicsList = (exam.units || []).map((u) => `- ${u.label}`).join('\\n');
  const description = `Materia: ${exam.subject}\\nExamen: ${exam.title}\\nPonderación: ${exam.weight || 'N/A'}\\nAula: ${exam.classroom || 'Sin especificar'}\\n\\nTemas:\\n${topicsList}\\n\\nNotas: ${exam.notes || ''}`;

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Safad//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:exam-${exam.id}-${Date.now()}@safad.app`,
    `DTSTAMP:${formatDateIcs(new Date())}`,
    `DTSTART:${formatDateIcs(startDate)}`,
    `DTEND:${formatDateIcs(endDate)}`,
    `SUMMARY:Examen: ${exam.subject} - ${exam.title}`,
    `DESCRIPTION:${description}`,
    `LOCATION:${exam.classroom || ''}`,
    'STATUS:CONFIRMED',
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'DESCRIPTION:Recordatorio 24 horas antes del examen',
    'ACTION:DISPLAY',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Examen_${exam.subject.replace(/[^a-zA-Z0-9]/g, '_')}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
