import fs from 'fs';

const files = [
  'src/components/ConfirmDeleteAllModal.jsx',
  'src/components/FocusModeModal.jsx',
  'src/components/AcademicToolsSection.jsx',
  'src/components/PomodoroSection.jsx'
];

let totalErrors = 0;

files.forEach(f => {
  console.log(`\n========================================`);
  console.log(`Verificando: ${f}`);
  console.log(`========================================`);
  const c = fs.readFileSync(f, 'utf8');

  // Sub-12px check
  const sub12 = c.match(/text-\[(?:8|9|10|11)px\]/g) || [];
  if (sub12.length > 0) {
    console.error(`❌ [FAIL] Encontradas ${sub12.length} clases sub-12px:`, sub12);
    totalErrors += sub12.length;
  } else {
    console.log(`✔ [PASS] Cero clases de microtipografía sub-12px.`);
  }

  // rounded-3xl check
  const r3xl = c.match(/rounded-3xl/g) || [];
  if (r3xl.length > 0) {
    console.error(`❌ [FAIL] Encontradas ${r3xl.length} clases rounded-3xl.`);
    totalErrors += r3xl.length;
  } else {
    console.log(`✔ [PASS] Cero clases rounded-3xl.`);
  }

  // blur orbs check
  const blurOrbs = c.match(/blur-\[(?:80|90|100|110|120|130|140|150|160)px\]/g) || [];
  if (blurOrbs.length > 0) {
    console.error(`❌ [FAIL] Encontrados ${blurOrbs.length} orbes blur excesivos:`, blurOrbs);
    totalErrors += blurOrbs.length;
  } else {
    console.log(`✔ [PASS] Cero orbes de resplandor difuso excesivo.`);
  }

  // glass classes check
  const glass = c.match(/glass-(?:panel|panel-elevated|input)/g) || [];
  if (glass.length > 0) {
    console.error(`❌ [FAIL] Encontradas ${glass.length} clases glass:`, glass);
    totalErrors += glass.length;
  } else {
    console.log(`✔ [PASS] Cero clases glass obsoletas; se usan tokens semánticos.`);
  }

  // Buttons type and focus-visible check
  const lines = c.split('\n');
  let inButton = false;
  let btnText = '';
  let btnLine = 0;
  let totalBtns = 0;
  let missingType = 0;
  let missingRing = 0;

  lines.forEach((l, i) => {
    if (l.includes('<button')) {
      inButton = true;
      btnText = l;
      btnLine = i + 1;
      totalBtns++;
    } else if (inButton) {
      btnText += ' ' + l;
      if (l.includes('</button>') || (l.trim().endsWith('>') && !l.includes('=>'))) {
        inButton = false;
        if (!btnText.includes('type=')) {
          console.error(`❌ [FAIL] Botón en L${btnLine} sin type="button":`, btnText.slice(0, 80));
          missingType++;
          totalErrors++;
        }
        if (!btnText.includes('focus-visible:ring')) {
          console.error(`❌ [FAIL] Botón en L${btnLine} sin focus-visible:ring:`, btnText.slice(0, 80));
          missingRing++;
          totalErrors++;
        }
      }
    }
  });

  console.log(`Encontrados ${totalBtns} botones <button> en el archivo.`);
  if (missingType === 0 && missingRing === 0) {
    console.log(`✔ [PASS] El 100% de los botones tienen type="button" y estilos accesibles focus-visible.`);
  }
});

console.log(`\n========================================`);
if (totalErrors === 0) {
  console.log(`🎉 VERIFICACIÓN DE ETAPA 4 EXITOSA: 0 ERRORES.`);
  process.exit(0);
} else {
  console.error(`💥 VERIFICACIÓN DE ETAPA 4 FALLÓ CON ${totalErrors} ERRORES.`);
  process.exit(1);
}
