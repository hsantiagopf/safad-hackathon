import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Navbar } from './components/Navbar';
import { cloud } from './cloudSync';
import {TodayView} from './components/TodayView';
import {ProgressView} from './components/ProgressView';
import {AiInsights} from './components/AiInsights';
import {GuidedTour} from './components/GuidedTour';
import {useGuidedTour} from './utils/useGuidedTour';
import {enabled as cloudEnabled} from './components/cloudApi.mjs';
import {resolveViewId} from './components/ui/tokens';
import { ClosingLine } from './components/StatsBanner';
import { FilterBar } from './components/FilterBar';
import { ExamCard } from './components/ExamCard';
import { ExamModal } from './components/ExamModal';
import { ExamDetailsModal } from './components/ExamDetailsModal';
import { FocusModeModal } from './components/FocusModeModal';
import { AcademicToolsSection } from './components/AcademicToolsSection';
import { PomodoroSection } from './components/PomodoroSection';
import { FloatingPomodoroBar } from './components/FloatingPomodoroBar';
import { TransitionAlertOverlay } from './components/TransitionAlertOverlay';
import { ConfirmDeleteAllModal } from './components/ConfirmDeleteAllModal';
import { EmptyState } from './components/EmptyState';
import { Toast } from './components/Toast';
import { generateInitialExams, isExamFinalized } from './types/exam';
import { getInitialRewardsState } from './utils/pomodoro';
import { playSuccessChime } from './utils/audio';
import { usePomodoroSystem } from './utils/usePomodoroSystem';
import { useSpotifyPomodoroSync } from './integrations/spotify/useSpotifyPomodoroSync';
import { ensureIds } from './storage/ids';
import { StorageWarningBanner } from './components/StorageWarningBanner';
import { downloadText } from './storage/download';
import { deliverBlob, describeSummary } from './storage/backup/deliver';
import { backupFileName } from './storage/backup/service';
import { rememberUndo, readUndo, clearUndo } from './storage/app/undoOffer';
import { UndoToast, BackupNudge } from './components/UndoToast';
import { BackupPanel } from './components/BackupPanel';
import { RiskBanner, BackupChip } from './components/RiskBanner';
import { useBackupAlerts } from './storage/app/useBackupAlerts';
import { RestorePointsModal } from './components/RestorePointsModal';
import { normalizeExams, unitProgress, toggleUnitInExam, addUnitToExam } from './domain/scope';
import {emptyAcademic,normalizeAcademic,projectExams,syncExams,validAcademic} from './domain/academic';
import {Neural} from './components/Neural';
import {credit,feedback} from './domain/flow';
import {makeId} from './domain/scope';
import { Plus } from 'lucide-react';

export default function App({ persistence }) {
  // El estado inicial llega cargado y saneado del adaptador de persistencia (IndexedDB o localStorage)
  const [rawExams,setRawExams]=useState(persistence.initial.exams);
  const [academic,setAcademic]=useState(()=>normalizeAcademic(persistence.initial.academic,rawExams));
  const [preset,setPreset]=useState(null);
  const exams=useMemo(()=>projectExams(academic,rawExams),[academic,rawExams]);
  function setExams(next){
    setAcademic(a=>syncExams(a,exams,next));
    setRawExams(next);
  }
  useEffect(()=>{
    if(persistence.initial.academic!=null&&!validAcademic(persistence.initial.academic)){
      showToast('El catálogo está dañado. Restaura una copia antes de editar.');
      return;
    }
    if(academic.subjects.length||persistence.initial.academic||academic!==initialCatalog.current)
      persistence.saveAcademic(academic);
  },[academic]);
  const initialCatalog=useRef(academic);

  // Examen fijado como protagonista en el Hero Countdown
  const [pinnedExamId, setPinnedExamId] = useState(persistence.initial.pinnedExamId);

  // Guardar ante cualquier cambio (cada motor decide qué escribir)
  useEffect(() => {
    persistence.saveExams(rawExams);
  }, [rawExams]);

  useEffect(() => {
    persistence.savePinned(pinnedExamId);
  }, [pinnedExamId]);

  // Filtros y búsquedas
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all'); // 'all', 'critical', 'week', 'completed', 'subject'
  const [selectedSubject, setSelectedSubject] = useState('all');
  const [sortBy, setSortBy] = useState('nearest'); // 'nearest', 'furthest', 'subject', 'studyProgress'
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'

  // Filtro de visibilidad rápida: ocultar o mostrar exámenes finalizados (persistente)
  const [hideFinalized, setHideFinalized] = useState(persistence.initial.hideFinalized);

  useEffect(() => {
    persistence.saveHideFinalized(hideFinalized);
  }, [hideFinalized]);

  // Modales
  const [isRestorePointsOpen, setIsRestorePointsOpen] = useState(false);
  const [isBackupPanelOpen, setIsBackupPanelOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleteAllModalOpen, setIsDeleteAllModalOpen] = useState(false);
  const [editingExam, setEditingExam] = useState(null);
  const [selectedDetailsExam, setSelectedDetailsExam] = useState(null);
  const [detailsTab, setDetailsTab] = useState('checklist'); // 'checklist', 'pace', 'grade'
  const [focusExam, setFocusExam] = useState(null);

  // Mensajes de Toast informativos
  const [toastMessage, setToastMessage] = useState('');
  const showToast = (msg, duration = 3000) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), duration);
  };

  // «Deshacer» tras importar o borrar (30 s; sobrevive a la recarga que sigue a una restauración)
  const [undoOffer, setUndoOffer] = useState(() => readUndo());
  useEffect(() => {
    if (!undoOffer) return undefined;
    const timer = setTimeout(() => {
      clearUndo();
      setUndoOffer(null);
    }, Math.max(0, undoOffer.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [undoOffer]);
  const dismissUndo = () => {
    clearUndo();
    setUndoOffer(null);
  };

  /** Reemplaza todos los datos y recarga: la app vuelve a leerlos del disco. */
  const replaceAndReload = async (run, message) => {
    const undoId = await persistence.replaceEverything(run);
    rememberUndo({ id: undoId, message });
    window.location.reload();
  };

  const handleRestorePoint = (id) =>
    replaceAndReload((backup) => backup.restoreCheckpoint(id), 'Punto de restauración aplicado.');

  const handleUndo = async () => {
    const { id } = undoOffer;
    dismissUndo();
    try {
      await persistence.replaceEverything((backup) => backup.restoreCheckpoint(id));
      rememberUndo({ message: 'Se recuperaron tus datos anteriores.' });
      window.location.reload();
    } catch (error) {
      alert('No se pudo deshacer: ' + error.message + '\nEl punto sigue en «Puntos de restauración».');
    }
  };

  const openDetailsWithTab = (exam, tab = 'checklist') => {
    setSelectedDetailsExam(exam);
    setDetailsTab(tab);
  };

  // Vista activa principal: 'countdowns' (Cuenta atrás), 'tools' (Estrategia/Simulador) o 'pomodoro' (Temporizador Flow & Recompensas)
  const [activeView, setActiveView] = useState(resolveViewId((typeof __NEURAL_ENTRY__!=='undefined'&&__NEURAL_ENTRY__)||location.pathname.endsWith('Safad-Neural.html')||location.hash==='#neural'?'neural':'hoy'));

  // Sistema independiente de Temporizador Pomodoro Científico y Recompensas
  const pomodoro = usePomodoroSystem(showToast, { exams, persistence, onPartial:block=>setAcademic(a=>credit(a,block)) });
  useEffect(()=>{
    const blocks=(pomodoro.rewards.sessionHistory||[]).filter(x=>x.objective).reverse();
    if(blocks.length)setAcademic(state=>blocks.reduce((a,b)=>credit(a,b.objective),state));
  },[pomodoro.rewards.sessionHistory]);
  const neuralProps={
    academic,update:setAcademic,exams,profile:pomodoro.config,active:pomodoro.objective,toast:showToast,
    openScope:e=>openDetailsWithTab(e,'checklist'),
    openExam:(s,e)=>{setPreset(s);setEditingExam(e||null);setIsModalOpen(true)},
    start:item=>{
      const {unitId,subjectId,examId,label}=item;
      if(pomodoro.objective?.unitId===unitId && (pomodoro.isRunning||pomodoro.elapsedSeconds>0)){
        setActiveView('pomodoro'); window.scrollTo(0,0); return true;
      }
      const started=pomodoro.startObjective({unitId,subjectId,examId,label,blockId:makeId('focus')});
      if(!started){
        showToast('Termina el bloque actual para iniciar otro. El objetivo sigue en tu plan.');
        return false;
      }
      setActiveView('pomodoro');
      window.scrollTo(0,0);
      return true;
    }
  };

  // Cierre (fase 2): valorar el mismo intento ya guardado; vincular al cierre actualiza ese intento.
  const linkClosingUnit=(state,closing,unitId)=>{
    const subject=state.subjects.find(s=>(s.units||[]).some(u=>u.id===unitId));
    const unit=subject?.units.find(u=>u.id===unitId);
    if(!subject||!unit) return state;
    return credit(state,{unitId,subjectId:subject.id,blockId:closing.blockId,seconds:closing.seconds||closing.minutes*60,time:Date.now(),label:unit.label});
  };
  const assessClosing=(decision,unitId)=>{
    setAcademic(a=>{
      const closing=pomodoro.closingSession;
      if(!closing) return a;
      if(closing.objective?.unitId) return feedback(a,closing.objective.blockId,decision);
      if(unitId){ const linked=linkClosingUnit(a,closing,unitId); return feedback(linked,closing.blockId,decision); }
      return a;
    });
  };
  const linkClosing=(unitId)=>{
    setAcademic(a=>{ const closing=pomodoro.closingSession; return closing?linkClosingUnit(a,closing,unitId):a; });
    showToast('Tema vinculado a esta sesión.');
  };

  // IA (fase 5): payloads mínimos y agregados; la caché por huella vive en AiInsights/servidor.
  const aiEnabled=Boolean(cloud.user);
  const aiCacheKey=cloud.user?.sub||'anon';
  const aiValidIds=useMemo(()=>({
    unitIds:new Set(academic.subjects.flatMap(s=>(s.units||[]).map(u=>u.id))),
    subjectIds:new Set(academic.subjects.map(s=>s.id)),
  }),[academic]);
  const orgPayload=useMemo(()=>({subjects:academic.subjects.map(s=>({id:s.id,name:s.name,units:(s.units||[]).map(u=>({id:u.id,label:u.label,after:u.after||[],source:u.source||null}))}))}),[academic]);
  const applyOrganizationSuggestions=(suggestions)=>{
    setAcademic(a=>{
      let next=a;
      for(const sug of suggestions){
        const subject=next.subjects.find(s=>s.id===sug.source)||next.subjects[0];
        if(!subject||subject.units.some(u=>canonical(u.label)===canonical(sug.label))) continue;
        const unit={id:makeId('unit'),label:sug.label,objective:sug.objective,status:'pending',coveredAt:null,manualWeight:null,createdAt:new Date().toISOString(),minutes:25,after:(sug.after||[]).filter(id=>subject.units.some(u=>u.id===id)),source:'Sugerencia de IA'};
        next=applyAcademic(next,{type:'subject',value:{...subject,units:[...subject.units,unit]}});
      }
      return next;
    });
    showToast('Sugerencias añadidas al temario: puedes editarlas o quitarlas desde la materia.');
  };
  const habitsPayload=useMemo(()=>({totalMinutes:pomodoro.rewards.totalMinutesStudied||0,totalBlocks:pomodoro.rewards.totalBlocksCompleted||0,dailyStreak:pomodoro.rewards.dailyStreak||0,subjects:academic.subjects.map(s=>s.name)}),[pomodoro.rewards.totalMinutesStudied,pomodoro.rewards.totalBlocksCompleted,pomodoro.rewards.dailyStreak,academic.subjects]);
  const conflictsPayload=useMemo(()=>({exams:exams.filter(e=>!e.archived&&!e.completed&&new Date(e.targetDate)>new Date()).map(e=>({id:e.id,subject:e.subject||e.title,date:e.targetDate,units:(e.units||[]).map(u=>u.label)})),subjects:academic.subjects.map(s=>s.name)}),[exams,academic.subjects]);

  // Tour guiado: solo primera visita sin datos; ?tour=1 lo fuerza y ?tour=skip lo desactiva.
  const tour = useGuidedTour({
    identity: cloud.user?.sub || 'guest',
    hasExistingData: exams.length > 0 || academic.subjects.length > 0 || (pomodoro.rewards.totalBlocksCompleted || 0) > 0 || (pomodoro.rewards.totalMinutesStudied || 0) > 0,
    hasAccountButton: cloudEnabled,
    hasExams: exams.length > 0,
    setView: (view) => setActiveView(resolveViewId(view)),
  });

  // Estado del almacenamiento: aviso único de datos dañados y aviso persistente mientras algo no se guarde
  const [storageStatus, setStorageStatus] = useState(persistence.status.get());
  useEffect(() => {
    setStorageStatus(persistence.status.get());
    return persistence.status.subscribe(setStorageStatus);
  }, []);
  const unsavedSections = persistence.unsavedSections();

  useEffect(() => {
    const notice = persistence.damagedNotice();
    if (!notice) return;
    console.warn(notice);
    showToast(notice, 9000);
    // Solo al montar: es el resultado de la carga inicial
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cambios hechos en otra pestaña: se releen del disco y se aplican aquí
  useEffect(
    () =>
      persistence.subscribeRemote((patch) => {
        if (patch.exams) setRawExams(patch.exams);
        if ('academic' in patch) setAcademic(normalizeAcademic(patch.academic,patch.exams||[]));
        if ('pinnedExamId' in patch) setPinnedExamId(patch.pinnedExamId);
        if ('hideFinalized' in patch) setHideFinalized(patch.hideFinalized);
        pomodoro.applyRemote(patch);
      }),
    []
  );

  // Respaldo: indicador, recordatorio (nunca con un bloque en marcha ni en la vista de enfoque) y riesgos
  const alerts = useBackupAlerts(persistence, {
    writeFailing: storageStatus.writeFailing,
    totalBlocks: pomodoro.rewards.totalBlocksCompleted,
    // Bloque en marcha, vista Flow o Modo Zen de un examen: no interrumpir. Con «Deshacer» a la vista, no gastarlo
    busy: pomodoro.isRunning || activeView === 'pomodoro' || Boolean(focusExam) || Boolean(undoOffer),
    hasData: exams.length > 0 || pomodoro.rewards.totalBlocksCompleted > 0,
  });

  // Integración opcional con Spotify: solo observa el Pomodoro (fail-silent, en segundo plano)
  useSpotifyPomodoroSync(pomodoro, showToast);

  // Referencia y estados para la sección visual de herramientas (Ritmo & Simulador)
  const toolsSectionRef = useRef(null);
  const [activeToolTab, setActiveToolTab] = useState('pace');
  const [selectedToolsExam, setSelectedToolsExam] = useState(null);

  const goToTools = (exam, tab = 'pace') => {
    if (exam) {
      setSelectedToolsExam(exam);
    }
    setActiveToolTab(tab);
    setActiveView('materias');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveSimulation = (examId, simData) => {
    setExams(
      exams.map((e) => (e.id === examId ? { ...e, gradeSimulation: simData } : e))
    );
    if (selectedDetailsExam && selectedDetailsExam.id === examId) {
      setSelectedDetailsExam((prev) => ({ ...prev, gradeSimulation: simData }));
    }
    showToast('Simulación de nota guardada en este examen');
  };

  // Examen que se mostrará en el Hero (solo considera exámenes activos no archivados)
  const heroExam = useMemo(() => {
    if (pinnedExamId) {
      const found = exams.find((e) => e.id === pinnedExamId && !e.archived);
      if (found) return found;
    }
    const now = new Date();
    const upcoming = [...exams]
      .filter((e) => !e.archived && !isExamFinalized(e, now))
      .sort((a, b) => new Date(a.targetDate).getTime() - new Date(b.targetDate).getTime());

    return upcoming[0] || exams.find((e) => !e.archived) || exams[0] || null;
  }, [exams, pinnedExamId]);

  // Lista única de materias para filtros (contextual a la vista activa o archivada)
  const availableSubjects = useMemo(() => {
    const pool = activeFilter === 'archived' ? exams.filter((e) => e.archived) : exams.filter((e) => !e.archived);
    return Array.from(new Set(pool.map((e) => e.subject))).filter(Boolean);
  }, [exams, activeFilter]);

  // Conteo para los chips de filtro y badges
  const counts = useMemo(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const dayMs = 24 * 3600 * 1000;

    const activeExams = exams.filter((e) => !e.archived);
    const archivedExams = exams.filter((e) => Boolean(e.archived));

    return {
      all: activeExams.length,
      pending: activeExams.filter((e) => !isExamFinalized(e, now)).length,
      critical: activeExams.filter((e) => !e.completed && (new Date(e.targetDate).getTime() - nowMs) > 0 && (new Date(e.targetDate).getTime() - nowMs) <= dayMs).length,
      week: activeExams.filter((e) => !e.completed && (new Date(e.targetDate).getTime() - nowMs) > 0 && (new Date(e.targetDate).getTime() - nowMs) <= 7 * dayMs).length,
      completed: activeExams.filter((e) => e.completed).length,
      finalized: activeExams.filter((e) => isExamFinalized(e, now)).length,
      archived: archivedExams.length,
    };
  }, [exams]);

  // Filtrado y ordenación de la lista de exámenes
  const filteredExams = useMemo(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const dayMs = 24 * 3600 * 1000;

    // Segmentación base: exámenes archivados vs activos
    let result = exams.filter((e) => activeFilter === 'archived' ? Boolean(e.archived) : !e.archived);

    // Búsqueda por texto (materia, título, aula o temas)
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((e) => {
        const inSubject = (e.subject || '').toLowerCase().includes(q);
        const inTitle = (e.title || '').toLowerCase().includes(q);
        const inClassroom = (e.classroom || '').toLowerCase().includes(q);
        const inTopics = (e.units || []).some((u) => (u.label || '').toLowerCase().includes(q));
        return inSubject || inTitle || inClassroom || inTopics;
      });
    }

    // Filtros rápidos
    if (activeFilter === 'pending') {
      result = result.filter((e) => !isExamFinalized(e, now));
    } else if (activeFilter === 'finalized') {
      result = result.filter((e) => isExamFinalized(e, now));
    } else if (activeFilter === 'critical') {
      result = result.filter((e) => !e.completed && (new Date(e.targetDate).getTime() - nowMs) > 0 && (new Date(e.targetDate).getTime() - nowMs) <= dayMs);
    } else if (activeFilter === 'week') {
      result = result.filter((e) => !e.completed && (new Date(e.targetDate).getTime() - nowMs) > 0 && (new Date(e.targetDate).getTime() - nowMs) <= 7 * dayMs);
    } else if (activeFilter === 'completed') {
      result = result.filter((e) => e.completed);
    } else if (activeFilter === 'subject' && selectedSubject !== 'all') {
      result = result.filter((e) => e.subject === selectedSubject);
    }

    // Toggle independiente: Ocultar exámenes finalizados
    if (hideFinalized && activeFilter !== 'finalized' && activeFilter !== 'archived') {
      result = result.filter((e) => !isExamFinalized(e, now));
    }

    // Ordenación
    result.sort((a, b) => {
      if (sortBy === 'nearest') {
        return new Date(a.targetDate).getTime() - new Date(b.targetDate).getTime();
      }
      if (sortBy === 'furthest') {
        return new Date(b.targetDate).getTime() - new Date(a.targetDate).getTime();
      }
      if (sortBy === 'subject') {
        return a.subject.localeCompare(b.subject);
      }
      if (sortBy === 'studyProgress') {
        const getPct = (e) => {
          const { done, total } = unitProgress(e, now);
          return total === 0 ? 0 : (done / total) * 100;
        };
        return getPct(b) - getPct(a);
      }
      return 0;
    });

    return result;
  }, [exams, searchQuery, activeFilter, selectedSubject, sortBy, hideFinalized]);

  // Handlers para crear / editar / borrar
  const handleSaveExam = (examData) => {
    if (editingExam) {
      setExams(exams.map((e) => (e.id === examData.id ? examData : e)));
      showToast('¡Examen actualizado con éxito!');
    } else {
      setExams([examData, ...exams]);
      setPinnedExamId(examData.id);
      showToast('¡Nuevo examen creado y fijado en pantalla!');
    }
    setEditingExam(null);
  };

  const handleDeleteExam = (id) => {
    const toDelete = exams.find((e) => e.id === id);
    if (!toDelete) return;

    if (window.confirm(`¿Estás seguro de eliminar el examen "${toDelete.title}" de ${toDelete.subject}?`)) {
      setExams(exams.filter((e) => e.id !== id));
      if (pinnedExamId === id) {
        setPinnedExamId(null);
      }
      showToast('Examen eliminado');
    }
  };

  const handleToggleComplete = (id) => {
    setExams(
      exams.map((e) => {
        if (e.id === id) {
          const newStatus = !e.completed;
          showToast(newStatus ? '¡Examen marcado como completado! 🎉' : 'Examen marcado como pendiente');
          return { ...e, completed: newStatus };
        }
        return e;
      })
    );
  };

  // Handlers para el Sistema de Archivado Independiente de Exámenes Concluidos
  const handleArchiveExam = (id) => {
    setExams(
      exams.map((e) => {
        if (e.id === id) {
          return { ...e, archived: true, archivedAt: new Date().toISOString() };
        }
        return e;
      })
    );
    if (pinnedExamId === id) {
      setPinnedExamId(null);
    }
    showToast('📦 Examen archivado. Puedes consultarlo en el filtro "Archivados".');
  };

  const handleUnarchiveExam = (id) => {
    setExams(
      exams.map((e) => {
        if (e.id === id) {
          return { ...e, archived: false, archivedAt: null };
        }
        return e;
      })
    );
    showToast('✓ Examen restaurado a tu lista activa.');
  };

  const handleArchiveAllFinalized = () => {
    const now = new Date();
    let count = 0;
    setExams(
      exams.map((e) => {
        if (!e.archived && isExamFinalized(e, now)) {
          count++;
          return { ...e, archived: true, archivedAt: new Date().toISOString() };
        }
        return e;
      })
    );
    if (count > 0) {
      showToast(`📦 ${count} ${count === 1 ? 'examen concluido ha sido archivado' : 'exámenes concluidos han sido archivados'}.`);
    } else {
      showToast('No hay exámenes concluidos pendientes de archivar.');
    }
  };

  const handleRestoreAllArchived = () => {
    let count = 0;
    setExams(
      exams.map((e) => {
        if (e.archived) {
          count++;
          return { ...e, archived: false, archivedAt: null };
        }
        return e;
      })
    );
    if (count > 0) {
      showToast(`✓ Se han restaurado ${count} exámenes a la lista activa.`);
    }
  };

  // Marca/desmarca una unidad. Una unidad cubierta que necesita repaso se marca como repasada
  // sin perder su progreso; `options.restoreCoveredAt` deshace un repaso.
  const handleToggleTopic = (examId, unitId, options = {}) => {
    const target = exams.find((e) => e.id === examId);
    if (!target) return null;
    const outcome = toggleUnitInExam(target, unitId, new Date(), options);
    if (outcome.result === 'missing') return outcome;
    setExams(exams.map((e) => (e.id === examId ? outcome.exam : e)));

    const name = outcome.label || 'Tema';
    if (outcome.result === 'covered') {
      playSuccessChime();
      showToast(`✓ "${name}" completado: Se liberó tiempo en el cronograma`);
    } else if (outcome.result === 'reviewed') {
      playSuccessChime();
      showToast(`✓ "${name}" repasado`);
    } else if (outcome.result === 'restored') {
      showToast('Repaso deshecho (vuelve al plan)');
    } else {
      showToast('Tema desmarcado (reincorporado al tiempo de estudio)');
    }
    return outcome;
  };

  // Sustituye un examen por su versión actualizada (señales, pesos, exclusiones)
  const handleUpdateExamScope = (updatedExam, message) => {
    setExams(exams.map((e) => (e.id === updatedExam.id ? updatedExam : e)));
    if (message) showToast(message);
  };

  const handleAddTopic = (examId, topicText) => {
    setExams(
      exams.map((e) => {
        if (e.id === examId) {
          return addUnitToExam(e, topicText);
        }
        return e;
      })
    );
    showToast('Tema agregado al temario de estudio');
  };

  const handlePinExam = (id) => {
    if (pinnedExamId === id) {
      setPinnedExamId(null);
      showToast('Examen desfijado de la cabecera');
    } else {
      setPinnedExamId(id);
      showToast('¡Examen fijado en la pantalla principal!');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Backup JSON unificado (formato anterior). Sale de lo que hay en pantalla: sirve aunque no se pueda guardar
  const exportJsonBackup = () => {
    const fullBackup = {
      backupVersion: 2,
      academic,
      exportedAt: new Date().toISOString(),
      exams,
      pinnedExamId,
      pomodoro: pomodoro.exportPomodoroBackup(),
    };
    // Object URL (no `data:` URI): no triplica la memoria ni choca con los límites de URL
    downloadText(
      JSON.stringify(fullBackup, null, 2),
      `safad_backup_${new Date().toISOString().split('T')[0]}.json`
    );
    showToast('Copia de seguridad completa descargada (Exámenes + Pomodoro)');
  };

  // Respaldo comprimido (.safad.gz) con TODO el historial, leído del disco
  const handleExportData = async () => {
    if (!persistence.backup || persistence.status.get().writeFailing) {
      exportJsonBackup();
      return;
    }
    try {
      const { blob, summary } = await persistence.backup.exportBlob();
      const result = await deliverBlob(blob, backupFileName());
      if (result === 'cancelled') return;
      await persistence.backup.markBackedUp('export', summary);
      showToast(result === 'shared' ? 'Respaldo compartido' : 'Respaldo descargado (exámenes, progreso e historial)');
    } catch (error) {
      console.warn('No se pudo crear el respaldo comprimido', error);
      exportJsonBackup();
    }
  };

  // Importar: un .safad.gz reemplaza todo (con confirmación); un JSON anterior sigue sus reglas de siempre
  const handleImportData = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isSafad = persistence.backup
      ? await persistence.backup.isBackupFile(file)
      : /\.(gz|ndjson)$/i.test(file.name);
    if (isSafad) await importSafadBackup(file);
    else await importJsonBackup(file);
  };

  const importSafadBackup = async (file) => {
    if (!persistence.backup) {
      alert('Este navegador no puede abrir respaldos .safad.gz ahora mismo. Usa un backup .json.');
      return;
    }
    try {
      const importable = await persistence.backup.read(file);
      const warning = pomodoro.isRunning ? '\n\nEl bloque en curso se perderá.' : '';
      const question =
        '¿Restaurar este respaldo?\n\nContiene ' +
        describeSummary(importable.summary) +
        '.\n\nReemplaza tus datos actuales (antes se guarda un punto de restauración).' +
        warning;
      if (!window.confirm(question)) return;
      await replaceAndReload((backup) => backup.apply(importable), 'Respaldo restaurado.');
    } catch (error) {
      alert('No se pudo importar el respaldo: ' + error.message + '\nTus datos no han cambiado.');
    }
  };

  // Backup JSON (v2 unificado con Exámenes + Pomodoro, solo Pomodoro, o el array clásico v1)
  const importJsonBackup = async (file) => {
    try {
      const parsed = JSON.parse(await file.text());
      // Punto de restauración antes de reemplazar nada
      let undoId = null;
      if (persistence.backup) {
        try {
          undoId = await persistence.backup.checkpoint('pre-import');
        } catch (error) {
          console.warn('Sin punto de restauración previo a importar', error);
          if (!window.confirm('No se pudo guardar un punto de restauración. ¿Importar de todos modos?')) return;
        }
      }
      const offerUndo = () => {
        if (undoId) setUndoOffer(rememberUndo({ id: undoId, message: 'Backup importado.' }));
      };

      // Caso 1: Formato clásico v1 (Array directo de exámenes)
      if (Array.isArray(parsed)) {
        persistence.onReplaceExams(); // importar reemplaza a propósito
        const incoming=ensureIds(normalizeExams(parsed), 'exam');
        setRawExams(incoming);
        setAcademic(normalizeAcademic(null,incoming));
        showToast(`¡Se restauraron ${parsed.length} exámenes correctamente!`);
        offerUndo();
        return;
      }

      // Caso 2: Formato unificado v2 ({ exams, pinnedExamId, pomodoro }) o backup directo de Pomodoro
      if (parsed && typeof parsed === 'object') {
        let restoredExamsCount = null;
        let restoredPomodoroOk = false;

        if (Array.isArray(parsed.exams)) {
          persistence.onReplaceExams();
          const incoming=ensureIds(normalizeExams(parsed.exams), 'exam');
          setRawExams(incoming);
          setAcademic(normalizeAcademic(parsed.academic,incoming));
          restoredExamsCount = parsed.exams.length;
          if (parsed.pinnedExamId !== undefined) {
            setPinnedExamId(parsed.pinnedExamId || null);
          }
        }

        const rawPomodoro =
          parsed.pomodoro && typeof parsed.pomodoro === 'object'
            ? parsed.pomodoro
            : parsed.rewards && parsed.config
            ? parsed
            : null;

        if (rawPomodoro) {
          const pomoResult = pomodoro.restorePomodoroBackup(rawPomodoro);
          if (!pomoResult.isValid) {
            alert(pomoResult.error || 'El progreso de Pomodoro en el backup no es válido.');
            if (restoredExamsCount !== null) {
              offerUndo();
              showToast(
                `Se restauraron ${restoredExamsCount} exámenes (el progreso Pomodoro fue rechazado por integridad).`
              );
            }
            return;
          }
          restoredPomodoroOk = true;
        }

        if (restoredExamsCount !== null || restoredPomodoroOk) offerUndo();
        if (restoredExamsCount !== null && restoredPomodoroOk) {
          showToast(
            `¡Backup restaurado: ${restoredExamsCount} exámenes y todo tu progreso Pomodoro!`
          );
        } else if (restoredPomodoroOk) {
          showToast('¡Progreso, perfiles y recompensas de Pomodoro restaurados con éxito!');
        } else if (restoredExamsCount !== null) {
          showToast(`¡Se restauraron ${restoredExamsCount} exámenes correctamente!`);
        } else {
          alert('El archivo no contiene un formato de backup válido.');
        }
        return;
      }

      alert('El archivo no contiene un formato de backup válido.');
    } catch (err) {
      alert('Error al leer el archivo JSON: ' + err.message);
    }
  };

  // Es una demostración: AÑADE los ejemplos que falten y no toca nada de lo que ya hay (ni exámenes, ni el
  // fijado, ni el progreso del Pomodoro). Antes reemplazaba todo sin avisarlo.
  const handleLoadSamples = () => {
    const existing = new Set(exams.map((e) => e.id));
    const missing = normalizeExams(generateInitialExams()).filter((e) => !existing.has(e.id));
    if (missing.length === 0) {
      showToast('Los exámenes de ejemplo ya están cargados');
      return;
    }
    setExams([...exams, ...missing]);
    showToast(`Se añadieron ${missing.length} exámenes de ejemplo. No se ha borrado nada.`);
  };

  const handleConfirmDeleteAll = async () => {
    if (persistence.backup) {
      await deleteAllAtomically();
      return;
    }
    persistence.onDeleteAll(); // borrar todo (confirmado) reemplaza a propósito
    setExams([]);
    setAcademic(emptyAcademic());
    setPinnedExamId(null);
    setSelectedDetailsExam(null);
    setSelectedToolsExam(null);
    setFocusExam(null);
    setEditingExam(null);
    pomodoro.resetPomodoroData();
    showToast('✓ Se han eliminado todos los datos. Ya puedes agregar tus exámenes.');
  };

  // Con IndexedDB: punto de restauración, todo en UNA transacción (o se borra todo o nada) y recarga
  const deleteAllAtomically = async () => {
    let undoId = null;
    try {
      undoId = await persistence.backup.checkpoint('pre-delete-all');
    } catch (error) {
      console.warn('Sin punto de restauración previo al borrado', error);
      if (!window.confirm('No se pudo guardar un punto de restauración. ¿Borrar de todos modos?')) return;
    }
    const wasLinked = alerts.state.link.linked;
    try {
      // Antes de borrar: si siguiera vinculado, guardaría el vacío encima del archivo
      await persistence.linkedFile.unlink();
      persistence.onDeleteAll();
      await persistence.replaceEverything((backup) =>
        backup.replaceData({
          exams: [],
          profiles: [],
          settings: { hideFinalized },
          rewards: getInitialRewardsState(),
          sessions: [],
          claims: [],
        })
      );
    } catch (error) {
      alert('No se pudo borrar: ' + error.message + '\nTus datos no han cambiado.');
      return;
    }
    const unlinked = wasLinked ? ' El archivo vinculado se desvinculó y conserva lo anterior.' : '';
    rememberUndo({ id: undoId, message: 'Se eliminaron todos los datos.' + unlinked });
    window.location.reload();
  };

  // Mantener actualizado el modal de detalles si cambia la lista
  const currentDetailsExam = selectedDetailsExam ? exams.find((e) => e.id === selectedDetailsExam.id) : null;
  const currentFocusExam = focusExam ? exams.find((e) => e.id === focusExam.id) : null;

  return (
    <div className="min-h-screen bg-surface-base text-text-primary flex flex-col font-sans">
      <GuidedTour open={tour.open} step={tour.step} steps={tour.steps} index={tour.index} onNext={tour.next} onBack={tour.back} onSkip={tour.skip} onFinish={tour.finish} />
      <Toast message={toastMessage} />
      <UndoToast offer={undoOffer} onUndo={handleUndo} onClose={dismissUndo} />
      <BackupNudge
        message={alerts.nudge}
        onExport={() => {
          alerts.dismissNudge();
          handleExportData();
        }}
        onClose={alerts.dismissNudge}
      />

      {/* Navbar: logo · vistas · hora · menú */}
      <Navbar
        onOpenNewExamModal={() => {
          setEditingExam(null);
          setIsModalOpen(true);
        }}
        onExportData={handleExportData}
        onImportData={handleImportData}
        onLoadSamples={handleLoadSamples}
        onRequestDeleteAllData={() => setIsDeleteAllModalOpen(true)}
        exportLabel={persistence.backup ? 'Exportar respaldo (.safad.gz)' : 'Exportar backup (.json)'}
        onOpenRestorePoints={persistence.backup ? () => setIsRestorePointsOpen(true) : undefined}
        backupHealth={alerts.health}
        onOpenBackupPanel={persistence.backup ? () => setIsBackupPanelOpen(true) : undefined}
        totalExams={counts.all}
        activeExamsCount={counts.pending}
        activeView={activeView}
        onChangeView={(view) => {
          setActiveView(resolveViewId(view));
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        pomodoroActive={pomodoro.isRunning}
        onReplayTour={tour.replay}
      />

      <StorageWarningBanner sections={unsavedSections} status={storageStatus} onExport={handleExportData} />
      <RiskBanner degraded={persistence.engine === 'legacy'} eviction={alerts.eviction} onExport={handleExportData} />
      <BackupChip
        problem={alerts.state.link.problem}
        onResume={async () => {
          await persistence.linkedFile.resume();
          await persistence.monitor.refresh();
        }}
        onRelink={() => setIsBackupPanelOpen(true)}
      />

      {/* Contenedor Principal */}
      <main className={`${activeView === 'pomodoro' ? 'flow-workspace' : 'max-w-6xl px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10'} mx-auto pb-28 md:pb-16 flex-1 w-full`}>

        {activeView==='pomodoro'&&pomodoro.objective&&<div className="nn nn-card mb-3"><b>{academic.subjects.find(s=>s.id===pomodoro.objective.subjectId)?.name} · {pomodoro.objective.label}</b>
          <p>{academic.subjects.find(s=>s.id===pomodoro.objective.subjectId)?.units.find(u=>u.id===pomodoro.objective.unitId)?.objective}</p></div>}
        {/* VISTA HOY: actividad recomendada y próximos parciales */}
        {activeView === 'hoy' && (
          <TodayView
            academic={academic}
            exams={exams}
            focusMinutes={pomodoro.config.focusMinutes}
            pomodoroRunning={pomodoro.isRunning}
            pomodoroElapsed={pomodoro.elapsedSeconds}
            onStart={(item) => neuralProps.start(item)}
            onOpenFlow={() => { setActiveView('pomodoro'); window.scrollTo(0,0); }}
            onRegisterSubject={() => setActiveView('materias')}
            onOpenExam={(e) => openDetailsWithTab(e, 'checklist')}
          />
        )}
        {/* VISTA MATERIAS: materias, temarios, parciales, materiales y simulador */}
        {activeView === 'materias' && (
          <div key="materias" className="flex flex-col gap-12 sm:gap-14 enter">
            <Neural {...neuralProps}/>
            <AiInsights enabled={aiEnabled} cacheKey={aiCacheKey} type="organization" payload={orgPayload} validIds={aiValidIds} title="Organización académica con IA" onApplyOrganization={applyOrganizationSuggestions}/>
            <AiInsights enabled={aiEnabled} cacheKey={aiCacheKey} type="conflicts" payload={conflictsPayload} validIds={aiValidIds} title="Planificación con IA"/>
            {/* Bloque B: todos los exámenes */}
            {exams.length > 0 && (
              <section className="flex flex-col gap-6" aria-labelledby="all-exams-title" data-tour="materias-exams">
                <div className="flex items-center justify-between gap-4">
                  <h3 id="all-exams-title" className="text-lg sm:text-xl font-semibold tracking-tight text-text-primary">
                    Todos tus exámenes
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingExam(null);
                      setIsModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold border border-border-strong text-text-primary hover:bg-surface-card transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/70"
                  >
                    <Plus className="w-4 h-4" />
                    Añadir
                  </button>
                </div>

                <FilterBar
                  searchQuery={searchQuery}
                  setSearchQuery={setSearchQuery}
                  activeFilter={activeFilter}
                  setActiveFilter={setActiveFilter}
                  selectedSubject={selectedSubject}
                  setSelectedSubject={setSelectedSubject}
                  sortBy={sortBy}
                  setSortBy={setSortBy}
                  viewMode={viewMode}
                  setViewMode={setViewMode}
                  availableSubjects={availableSubjects}
                  counts={counts}
                  hideFinalized={hideFinalized}
                  setHideFinalized={setHideFinalized}
                  onArchiveAllFinalized={handleArchiveAllFinalized}
                  onRestoreAllArchived={handleRestoreAllArchived}
                />

                {filteredExams.length > 0 ? (
                  <div
                    className={
                      viewMode === 'grid'
                        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 items-start'
                        : 'flex flex-col gap-3'
                    }
                  >
                    {filteredExams.map((exam) => (
                      <ExamCard
                        key={exam.id}
                        exam={exam}
                        isPinned={pinnedExamId === exam.id || (!pinnedExamId && heroExam?.id === exam.id)}
                        onPinExam={handlePinExam}
                        onSelectExam={(e, tab) => openDetailsWithTab(e, tab || 'checklist')}
                        onOpenTools={(e) => goToTools(e, 'pace')}
                        onEditExam={(e) => {
                          setEditingExam(e);
                          setIsModalOpen(true);
                        }}
                        onDeleteExam={handleDeleteExam}
                        onToggleComplete={handleToggleComplete}
                        onArchiveExam={handleArchiveExam}
                        onUnarchiveExam={handleUnarchiveExam}
                        onOpenFocusMode={(e) => setFocusExam(e)}
                        viewMode={viewMode}
                      />
                    ))}
                  </div>
                ) : activeFilter === 'archived' ? (
                  <EmptyState
                    title="No tienes exámenes archivados"
                    description="Los exámenes que termines y archives se guardan aquí, fuera de tu lista activa."
                    actionLabel="Volver a exámenes activos"
                    onAction={() => {
                      setActiveFilter('all');
                      setSelectedSubject('all');
                    }}
                  />
                ) : (
                  <EmptyState
                    title="No hay exámenes con estos filtros"
                    hint={hideFinalized ? 'El filtro "Ocultar finalizados" está activo.' : undefined}
                    actionLabel="Restablecer filtros"
                    onAction={() => {
                      setSearchQuery('');
                      setActiveFilter('all');
                      setSelectedSubject('all');
                      setHideFinalized(false);
                    }}
                  />
                )}
              </section>
            )}

            {/* Bloque C: frase de cierre */}
            <ClosingLine exams={exams} />
          </div>
        )}

        {/* VISTA 2: RITMO DE ESTUDIO & SIMULADOR (dentro de Materias) */}
        {activeView === 'materias' && (
          <div key="tools" className="enter">
            <AcademicToolsSection
              exams={exams}
              activeExam={selectedToolsExam || heroExam}
              onSaveSimulation={handleSaveSimulation}
              onToggleTopic={handleToggleTopic}
              activeToolTab={activeToolTab}
              onToolTabChange={(tab) => setActiveToolTab(tab)}
              sectionRef={toolsSectionRef}
              focusExamId={selectedToolsExam?.id || null}
              onOpenScope={(examId) => {
                const target = exams.find((x) => x.id === examId);
                if (target) openDetailsWithTab(target, 'checklist');
              }}
              onFocusTopic={(examId, topicText) => {
                const exam = exams.find((e) => e.id === examId);
                const subject = academic.subjects.find((s) => (s.units || []).some((u) => u.label === topicText));
                const unit = subject?.units.find((u) => u.label === topicText);
                if (subject && unit && neuralProps.start({ unitId: unit.id, subjectId: subject.id, examId: exam?.id || null, label: unit.label })) return;
                if (pomodoro.objective) { setActiveView('pomodoro'); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
                showToast('Termina el bloque actual para iniciar otro.');
              }}
            />
          </div>
        )}

        {/* VISTA PROGRESO: dominio, tiempo y constancia; recompensas secundarias */}
        {activeView === 'progreso' && (
          <ProgressView
            persistence={persistence}
            academic={academic}
            rewards={pomodoro.rewards}
            onGoFlow={() => { setActiveView('pomodoro'); window.scrollTo(0,0); }}
            aiSlot={<AiInsights enabled={aiEnabled} cacheKey={aiCacheKey} type="habits" payload={habitsPayload} validIds={aiValidIds} title="Análisis de hábitos con IA" newSessions={pomodoro.rewards.sessionHistory?.length || 0}/>}
          />
        )}

        {/* VISTA 3: TEMPORIZADOR POMODORO CIENTÍFICO & SISTEMA DE RECOMPENSAS */}
        {activeView === 'pomodoro' && (
          <PomodoroSection
            pomodoro={pomodoro}
            onExportData={handleExportData}
            onImportData={handleImportData}
            subjects={academic.subjects}
            onAssessClosing={assessClosing}
            onLinkClosing={linkClosing}
            onFinishToday={() => setActiveView('hoy')}
          />
        )}

      </main>

      {/* Mini-Widget Flotante si el Pomodoro está corriendo o en curso mientras el usuario mira sus Exámenes */}
      <FloatingPomodoroBar
        isVisible={activeView !== 'pomodoro' && (pomodoro.isRunning || pomodoro.elapsedSeconds > 0)}
        mode={pomodoro.mode}
        formattedTime={pomodoro.formattedTime}
        isRunning={pomodoro.isRunning}
        isOvertime={pomodoro.isOvertime}
        comboCount={pomodoro.rewards.currentCombo}
        onToggleRun={pomodoro.toggleRun}
        onOpenPomodoroView={() => {
          setActiveView('pomodoro');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <footer className="hidden md:block border-t border-subtle py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 text-xs text-text-muted">
          <span>Safad</span>
          <span>{cloud.user ? 'Sincronización automática · Consulta el estado en Mi perfil' : 'Tus datos se guardan en este navegador. Inicia sesión para sincronizarlos entre dispositivos.'}</span>
        </div>
      </footer>

      {/* MODAL: Crear o Editar Examen */}
      <ExamModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setPreset(null);
          setEditingExam(null);
        }}
        onSave={handleSaveExam}
        editingExam={editingExam}
        courses={academic.subjects}
        preset={preset}
      />

      {/* MODAL: Detalles, Temario, Ritmo y Simulador de Nota */}
      <ExamDetailsModal
        isOpen={!!selectedDetailsExam}
        exam={currentDetailsExam}
        onClose={() => setSelectedDetailsExam(null)}
        onToggleTopic={handleToggleTopic}
        onAddTopic={handleAddTopic}
        onUpdateScope={handleUpdateExamScope}
        onEditExam={(e) => {
          setSelectedDetailsExam(null);
          setEditingExam(e);
          setIsModalOpen(true);
        }}
        onToggleComplete={handleToggleComplete}
        onPinExam={handlePinExam}
        onArchiveExam={handleArchiveExam}
        onUnarchiveExam={handleUnarchiveExam}
        isPinned={pinnedExamId === selectedDetailsExam?.id}
        initialTab={detailsTab}
        allExams={exams}
        onSaveSimulation={handleSaveSimulation}
      />

      {/* MODAL: Modo Enfoque / Pantalla Completa Zen */}
      <FocusModeModal
        isOpen={!!focusExam}
        exam={currentFocusExam}
        onClose={() => setFocusExam(null)}
      />

      {/* MODAL: Confirmación para Eliminar Todos los Datos Existentes */}
      <ConfirmDeleteAllModal
        isOpen={isDeleteAllModalOpen}
        onClose={() => setIsDeleteAllModalOpen(false)}
        onConfirm={handleConfirmDeleteAll}
        totalExams={exams.length}
        onExportBackup={handleExportData}
        exportLabel={persistence.backup ? 'Descargar respaldo (.safad.gz)' : 'Descargar backup (.json)'}
      />

      {persistence.backup && isBackupPanelOpen && (
        <BackupPanel
          persistence={persistence}
          state={alerts.state}
          health={alerts.health}
          onClose={() => setIsBackupPanelOpen(false)}
          onExport={handleExportData}
          onOpenRestorePoints={() => {
            setIsBackupPanelOpen(false);
            setIsRestorePointsOpen(true);
          }}
          showToast={showToast}
        />
      )}

      {persistence.backup && (
        <RestorePointsModal
          isOpen={isRestorePointsOpen}
          onClose={() => setIsRestorePointsOpen(false)}
          backup={persistence.backup}
          onRestore={handleRestorePoint}
        />
      )}

      {/* Superposición ambiental perimetral para notificaciones de Pomodoro */}
      <TransitionAlertOverlay />

    </div>
  );
}
