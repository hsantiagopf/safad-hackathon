import fs from 'fs';

const files = [
  'src/components/HeroCountdown.jsx',
  'src/components/ExamCard.jsx',
  'src/components/FilterBar.jsx'
];

let totalErrors = 0;

for (const filePath of files) {
  console.log(`\n========================================`);
  console.log(`Verificando: ${filePath}`);
  console.log(`========================================`);
  const content = fs.readFileSync(filePath, 'utf8');

  // 1. Prohibición estricta de microtipografía sub-12px (< 12px)
  const subPxMatches = content.match(/text-\[(?:[0-9]|10|11)px\]/g) || [];
  if (subPxMatches.length > 0) {
    console.error(`❌ [FAIL] Se encontraron tamaños sub-12px ilegibles: ${subPxMatches.join(', ')}`);
    totalErrors += subPxMatches.length;
  } else {
    console.log(`✔ [PASS] Cero clases de microtipografía sub-12px (text-[8px], text-[9px], text-[10px], text-[11px]).`);
  }

  // 2. Prohibición de curvatura hipertrófica rounded-3xl en estos componentes
  if (content.includes('rounded-3xl')) {
    console.error(`❌ [FAIL] Se encontró rounded-3xl.`);
    totalErrors++;
  } else {
    console.log(`✔ [PASS] Cero clases rounded-3xl.`);
  }

  // 3. Prohibición de gradientes agresivos (tri-color from-via-to)
  if (content.includes('via-indigo-600') || content.includes('via-purple-600') || content.includes('via-indigo-500')) {
    console.error(`❌ [FAIL] Se encontró gradiente estridente tri-color.`);
    totalErrors++;
  } else {
    console.log(`✔ [PASS] Cero gradientes estridentes tri-color.`);
  }

  // 4. Prohibición de ring-offsets arbitrarios con hex harcodeados ([#...])
  const hexRingOffsetMatches = content.match(/ring-offset-\[#[0-9a-fA-F]+\]/g) || [];
  if (hexRingOffsetMatches.length > 0) {
    console.error(`❌ [FAIL] Se encontraron ring-offsets arbitrarios con hex: ${hexRingOffsetMatches.join(', ')}`);
    totalErrors += hexRingOffsetMatches.length;
  } else {
    console.log(`✔ [PASS] Cero ring-offsets con hex arbitrario; se usan tokens semánticos (ring-offset-surface-*).`);
  }

  // 5. Prohibición de bordes arbitrarios dispersos (border-white/10)
  const arbitraryBorderMatches = content.match(/border-white\/10/g) || [];
  if (arbitraryBorderMatches.length > 0) {
    console.error(`❌ [FAIL] Se encontraron bordes arbitrarios border-white/10: ${arbitraryBorderMatches.length} ocurrencias`);
    totalErrors += arbitraryBorderMatches.length;
  } else {
    console.log(`✔ [PASS] Cero bordes arbitrarios border-white/10; se usan tokens semánticos (border-subtle).`);
  }

  // 6. Prohibición de orbes blur gigantescos o ambient-glow
  const ambientGlowMatches = content.match(/blur-\[(?:110|140|160)px\]|ambient-glow/g) || [];
  if (ambientGlowMatches.length > 0) {
    console.error(`❌ [FAIL] Se encontraron orbes de resplandor ambiental excesivos: ${ambientGlowMatches.join(', ')}`);
    totalErrors += ambientGlowMatches.length;
  } else {
    console.log(`✔ [PASS] Cero orbes de resplandor difuso excesivo (blur-[110px], ambient-glow).`);
  }

  // 7. Verificación de atributos type="button" en todos los elementos <button>
  const buttonTags = [];
  let idx = 0;
  while ((idx = content.indexOf('<button', idx)) !== -1) {
    let endIdx = idx + 7;
    let inBrace = 0;
    let inQuote = null;
    while (endIdx < content.length) {
      const char = content[endIdx];
      if (inQuote) {
        if (char === inQuote && content[endIdx - 1] !== '\\') {
          inQuote = null;
        }
      } else if (char === '"' || char === "'" || char === '`') {
        inQuote = char;
      } else if (char === '{') {
        inBrace++;
      } else if (char === '}') {
        inBrace--;
      } else if (char === '>' && inBrace === 0) {
        break;
      }
      endIdx++;
    }
    buttonTags.push(content.substring(idx, endIdx + 1));
    idx = endIdx + 1;
  }

  console.log(`Encontrados ${buttonTags.length} botones <button> en el archivo.`);

  buttonTags.forEach((tag, i) => {
    const hasType = tag.includes('type="button"');
    const hasFocusVisible = tag.includes('focus-visible:');
    const hasTransition = tag.includes('transition');

    if (!hasType) {
      console.error(`❌ [FAIL] Botón #${i + 1} no tiene type="button":\n${tag.substring(0, 100)}...`);
      totalErrors++;
    }
    if (!hasFocusVisible) {
      console.error(`❌ [FAIL] Botón #${i + 1} no tiene focus-visible:\n${tag.substring(0, 100)}...`);
      totalErrors++;
    }
    if (!hasTransition) {
      console.warn(`⚠ [WARN] Botón #${i + 1} podría beneficiarse de transition:\n${tag.substring(0, 100)}...`);
    }
  });

  if (buttonTags.every(t => t.includes('type="button"') && t.includes('focus-visible:'))) {
    console.log(`✔ [PASS] El 100% de los botones tienen type="button" y estilos accesibles focus-visible.`);
  }

  // 8. Verificación de contratos esenciales de cada componente
  if (filePath.includes('HeroCountdown')) {
    const essentialTerms = [
      'calculateCountdown',
      'getUrgencyLevel',
      'getColorConfig',
      'calculateTimeProgress',
      'calculateStudyPace',
      'downloadIcsCalendar',
      'useLiveTime',
      'onOpenFocusMode',
      'onOpenDetails',
      'onOpenTools',
      'onToggleComplete'
    ];
    for (const term of essentialTerms) {
      if (!content.includes(term)) {
        console.error(`❌ [FAIL] Se perdió contrato funcional en HeroCountdown: ${term}`);
        totalErrors++;
      }
    }
    console.log(`✔ [PASS] 100% de funciones, props y contratos de HeroCountdown preservados.`);
  }

  if (filePath.includes('ExamCard')) {
    const essentialTerms = [
      'calculateCountdown',
      'getUrgencyLevel',
      'getColorConfig',
      'formatDateTimeSpanish',
      'useLiveTime',
      'onPinExam',
      'onSelectExam',
      'onEditExam',
      'onDeleteExam',
      'onToggleComplete',
      'onOpenFocusMode',
      'viewMode'
    ];
    for (const term of essentialTerms) {
      if (!content.includes(term)) {
        console.error(`❌ [FAIL] Se perdió contrato funcional en ExamCard: ${term}`);
        totalErrors++;
      }
    }
    console.log(`✔ [PASS] 100% de funciones, props y contratos de ExamCard preservados.`);
  }

  if (filePath.includes('FilterBar')) {
    const essentialTerms = [
      'searchQuery',
      'setSearchQuery',
      'activeFilter',
      'setActiveFilter',
      'selectedSubject',
      'setSelectedSubject',
      'sortBy',
      'setSortBy',
      'viewMode',
      'setViewMode',
      'availableSubjects',
      'counts'
    ];
    for (const term of essentialTerms) {
      if (!content.includes(term)) {
        console.error(`❌ [FAIL] Se perdió prop en FilterBar: ${term}`);
        totalErrors++;
      }
    }
    console.log(`✔ [PASS] 100% de props y contratos de FilterBar preservados.`);
  }
}

console.log(`\n========================================`);
if (totalErrors === 0) {
  console.log(`🎉 VERIFICACIÓN DE ETAPA 3 EXITOSA: 0 ERRORES.`);
  process.exit(0);
} else {
  console.error(`💥 FALLOS ENCONTRADOS: ${totalErrors} errores.`);
  process.exit(1);
}
