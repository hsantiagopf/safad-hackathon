/**
 * Tour guiado (pasos puros): cubre todas las funciones de Safad en pocos pasos cortos.
 * `view` cambia la sección al llegar al paso; `target` es un selector [data-tour].
 * Los pasos condicionales se filtran en visibleTourSteps según el entorno/datos.
 */
export const TOUR_STEPS = [
  { id: 'welcome', view: null, target: null, title: 'Bienvenido a Safad', body: 'Te mostramos lo esencial en menos de un minuto. Puedes omitir el tour cuando quieras: no volverá a aparecer.' },
  { id: 'hoy', view: 'hoy', target: '[data-tour="hoy-recommendation"]', title: 'Hoy: una actividad a la vez', body: 'Safad elige un tema y te explica por qué: combina la fecha del parcial, lo que declaras que sabes, la dificultad y los prerrequisitos. Debajo verás tus próximos parciales.' },
  { id: 'hoy-start', view: 'hoy', target: '[data-tour="hoy-start"]', title: 'Empezar en un toque', body: '«Empezar a estudiar» abre Flow conservando materia, tema y examen. Si no te convence, «Cambiar actividad» propone otra y la anterior queda pendiente. Sin tema, cuenta como estudio libre.' },
  { id: 'materias-new', view: 'materias', target: '[data-tour="materias-new"]', title: 'Tus materias y materiales', body: 'Crea una materia escribiendo los temas o importando tu material (PDF, PPTX, DOCX o TXT). Al crear el temario puedes valorar cada tema o dejarlo «Sin evaluar».' },
  { id: 'materias-exams', view: 'materias', target: '[data-tour="materias-exams"]', title: 'Parciales, temario y señales', body: 'Aquí viven tus parciales: busca y filtra, abre el detalle para editar el temario y las señales de alcance, archiva exámenes pasados y consulta el ritmo de estudio.', when: 'exams' },
  { id: 'materias-tools', view: 'materias', target: '[data-tour="materias-tools"]', title: 'Ritmo y simulador de notas', body: 'Más abajo está el ritmo del semestre (qué estudiar cada día) y el simulador de nota mínima para aprobar, por materia o por examen.' },
  { id: 'flow', view: 'pomodoro', target: '[data-tour="flow-controls"]', title: 'Flow, sin fricción', body: 'Inicia, pausa y continúa desde aquí. Si terminas antes, «Terminar antes» guarda tus minutos reales sin recompensa; al cerrar puedes valorar el tema («No lo entiendo», «Tengo dudas» o «Lo domino») o vincularlo, y descansar o terminar por hoy.' },
  { id: 'flow-profile', view: 'pomodoro', target: '[data-tour="flow-profile"]', title: 'A tu ritmo de sesión', body: 'Elige un perfil (25/5, 52/17, 90/20…) o crea el tuyo. En Ajustes están las duraciones, el sonido, los descansos automáticos y la conexión con Spotify.' },
  { id: 'flow-zen', view: 'pomodoro', target: '[data-tour="flow-zen"]', title: 'Modo Zen y sonido ambiental', body: 'El Modo Zen pone el reloj a pantalla completa para tus apuntes (Esc para salir), con ambientes sonoros de estudio y el «Ahora suena» de Spotify.' },
  { id: 'flow-tabs', view: 'pomodoro', target: '[data-tour="flow-tab-progress"]', title: 'Logros, cofres y colección', body: 'Dentro de Flow, las pestañas Progreso y Colección reúnen misiones diarias, logros, historial, probabilidades del cofre, artefactos y tus premios personales.' },
  { id: 'progreso', view: 'progreso', target: '[data-tour="progress-summary"]', title: 'Tu progreso, claro', body: 'Primero lo importante: minutos efectivos, bloques completos, días activos y estudio libre. La comparativa por semanas solo aparece cuando hay datos en los dos periodos.' },
  { id: 'progreso-mastery', view: 'progreso', target: '[data-tour="progress-mastery"]', title: 'Dominio declarado, sin inventar', body: '«12 de 30 evaluados» no es «40 % dominado»: aquí se separan temas evaluados, dominados según tu valoración y cubiertos en el temario. El tiempo no se presenta como aprendizaje.' },
  { id: 'progreso-rewards', view: 'progreso', target: '[data-tour="progress-rewards"]', title: 'Recompensas en segundo plano', body: 'Niveles, cristales, rachas y premios quedan debajo, como motivación: no interrumpen tu sesión y puedes consultarlos cuando quieras.' },
  { id: 'menu', view: 'hoy', target: '[data-tour="nav-menu"]', title: 'Copias y datos, en el menú', body: 'El menú ≡ guarda lo secundario: exportar e importar respaldos, puntos de restauración, respaldo en disco, cargar exámenes de ejemplo, notificaciones, ambiente sonoro y borrar tus datos.' },
  { id: 'account', view: 'hoy', target: '[data-tour="account"]', title: 'Tu cuenta (opcional)', body: 'Con una cuenta gratuita sincronizas tus datos entre dispositivos y se activan los análisis de IA de organización, hábitos y planificación. Sin cuenta, todo lo demás funciona igual en este navegador.', when: 'account' },
  { id: 'finish', view: null, target: null, title: 'Ya puedes empezar', body: 'Eso es todo. Puedes repetir el tour cuando quieras desde el menú ≡ → «Ver tour guiado». ¡A estudiar!' },
];

export function visibleTourSteps({ hasAccountButton = false, hasExams = true } = {}) {
  return TOUR_STEPS.filter((s) => (s.when !== 'account' || hasAccountButton) && (s.when !== 'exams' || hasExams));
}

export function tourIndexAfter(steps, index, delta) {
  return Math.min(steps.length - 1, Math.max(0, index + delta));
}
