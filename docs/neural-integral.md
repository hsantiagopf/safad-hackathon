# Safad Neural

En la copia AWS, abre Neural y elige Nueva materia. Si ya hay parciales, sus materias aparecerán en la lista. Para combinar temarios anteriores, abre la ficha de una materia histórica y revisa el vínculo antes de confirmarlo. Los parciales futuros pueden compartir los mismos temas. Las señales y exclusiones de un examen son específicas de ese parcial.

Añade texto, PDF con texto seleccionable, DOCX o PPTX. La extracción no incluye OCR. El borrador local toma una línea por tema, admite correcciones y conserva referencias. Sin archivos, el catálogo inicial incluye cálculo, álgebra lineal, programación, estadística y física. Para otras materias hay un esquema provisional, editable, y generación específica opcional con Qwen.

La agenda usa los minutos de cada día y el perfil actual de Flow. Ajustar permite declarar días libres. El objetivo se puede reservar, iniciar o registrar como estudiado fuera de Flow. El tiempo externo no otorga premios. Valora el bloque al cerrar el cofre o más tarde desde el registro del día. La agenda proyecta hasta 366 días y muestra siete días locales.

## Desarrollo

- npm run dev inicia Vite. Para usar el servidor local de IA configura SAFAD_BEDROCK=1 en la sesión de desarrollo con credenciales ya autorizadas. Sin esa variable el desarrollo es local.
- npm run build y npm run build:neural producen la web y el HTML autónomo. El almacenamiento de un archivo local es independiente del sitio web. Usa una copia de seguridad antes de cambiar de origen.
- npm run build:amplify empaqueta la variante con POST /api/plan. Los estudiantes generan planes sin credenciales. El servidor requiere permisos de Bedrock en Ohio. El origen predeterminado es la vista previa de Safad. Para otro dominio configura SAFAD_SITE_ORIGIN. Cada instancia admite hasta 3 solicitudes simultáneas, 10 por minuto y 100 por hora. Estos controles no constituyen un límite de gasto de la cuenta. La compilación no publica el sitio.
- npm test y npm run test:neural comprueban las reglas y el servidor simulado. Después del build autónomo usa npm run test:neural-ui y node scripts/verify_materials_browser.mjs en Chrome con perfiles de prueba.
