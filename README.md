<div align="center">

# ⏳ Safad

### Cuenta atrás de exámenes · Pomodoro Flow · Neural con IA

**Del “¿qué estudio hoy?” a un plan con mapa de conceptos, ritmo diario y foco con recompensas.**

[![Demo en vivo](https://img.shields.io/badge/Demo_en_vivo-AWS_Amplify-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)](https://preview-i5ux--safad-hackathon.amplify.app/)
[![Neural](https://img.shields.io/badge/Neural_acceso_directo-8C4FFF?style=for-the-badge)](https://preview-i5ux--safad-hackathon.amplify.app/Safad-Neural.html)
[![Amazon Bedrock](https://img.shields.io/badge/Amazon_Bedrock-Qwen3_Next_80B-232F3E?style=for-the-badge&logo=amazonaws&logoColor=white)](docs/hackathon.md)
[![Local-first](https://img.shields.io/badge/Local--first-IndexedDB-2EA44F?style=for-the-badge)](docs/cuentas-aws.md)

</div>

> **Safad** combina la cuenta atrás de exámenes con el Pomodoro Flow: cabina de mando con barra RPG siempre
> visible, perfiles con base científica y su tipo de evidencia, Modo Zen en índigo-violeta y una economía de
> cristales rebalanceada (~100 por hora de estudio, premios con tipo y precio acotado, tiempo libre a 2 h de
> estudio por hora de ocio y bloqueo cerca de exámenes).

- **Demo en línea:** [Safad en AWS Amplify](https://preview-i5ux--safad-hackathon.amplify.app/)
  (con acceso directo a [Neural](https://preview-i5ux--safad-hackathon.amplify.app/Safad-Neural.html)).
  La generación de mapas con IA requiere la clave de acceso del entorno; el ejemplo de cálculo
  funciona sin clave y sin conexión.
- **Cómo usa AWS:** ver [Safad en AWS](#-safad-en-aws) más abajo.

- **Datos propios:** empieza en la base `safad` del navegador (IndexedDB) y, en la demo con cuenta creada, se
  sincroniza una copia con AWS. Como invitado no sale de tu navegador. El launcher se sirve en el puerto **3040**.
  Para traer tu progreso: exporta un respaldo donde lo tengas e impórtalo en Safad. Ver [Tus datos](#-tus-datos).
- **Desarrollo:** `npm install`, luego `npm run dev` (http://localhost:3040).
- **Ejecutable:** `npm run build:exe` genera `Safad.exe` (autónomo, app incrustada, puerto 3040).
- **Web (Netlify):** el sitio está enlazado al repositorio de GitHub; cada `git push` a `main` compila y publica
  con [`netlify.toml`](netlify.toml) (Node 22, `npm run build`, `dist/`). Subir `dist/` a mano sigue funcionando
  gracias a [`public/_redirects`](public/_redirects).
- **Pruebas:** `npm test` (lógica). Interfaz en Chrome headless: `npm run build`, `npm run dev -- --port 3042` y, en
  otra terminal, `npm run test:browser`.
- **Neural y AWS:** [`docs/neural-integral.md`](docs/neural-integral.md) ·
  [`docs/hackathon.md`](docs/hackathon.md) · [`docs/cuentas-aws.md`](docs/cuentas-aws.md).

### ✨ Safad en un vistazo

| | |
| :--- | :--- |
| ⏳ **Cuenta atrás** | Cuánto falta para cada parcial, con urgencia visual y temario por examen. |
| 🎯 **Hoy** | Qué estudiar hoy según urgencia, temas pendientes y tu carga real del día. |
| 🧠 **Neural** | Mapa de conceptos de un tema con IA (Bedrock) o ejemplo local sin conexión. |
| 🔥 **Flow** | Pomodoro con perfiles científicos, XP, cristales, misiones y Modo Zen. |
| ☁️ **Tu cuenta (opcional)** | En la demo, tus datos también se sincronizan con AWS para seguir en otro dispositivo. |

## ☁️ Safad en AWS

> **Local-first por diseño; AWS, solo donde aporta.** Tu navegador es la fuente de verdad y Safad funciona
> sin conexión. AWS entra en tres momentos: publicar la demo, sincronizar tu copia si creas cuenta, y
> generar con IA cuando se lo pides. Cada servicio tiene un solo trabajo:

```mermaid
flowchart LR
  Navegador --> Amplify[Amplify Gen 3<br/>web + /api/plan]
  Amplify --> Bedrock[Bedrock · Qwen3 Next 80B]
  Navegador -->|JWT| API[API Gateway v2] --> Lambda[Lambda · backup.py]
  Lambda --> S3[(S3 · tu copia)]
  Lambda --> Dynamo[(DynamoDB · versión y cuota)]
  Lambda --> Bedrock
```

| Servicio | Su trabajo en Safad | Cómo está implementado |
| :--- | :--- | :--- |
| **AWS Amplify Gen 3** | Publicar la demo | Hosting + compute Node mínimo (`server/amplify.js`); fallback SPA y `Safad-Neural.html` autónomo. El build comprueba que ningún secreto ni nombre de modelo entra en los estáticos. |
| **Amazon Bedrock** | Generar con IA, bajo demanda | Modelo **Qwen3 Next 80B A3B** (us-east-2, API Converse): planes de estudio vía `/api/plan` y mapas de Neural vía `/api/review` (con la clave del entorno), tutor/análisis (`/coach`, `/ai`) desde Lambda — todo el JSON validado antes de llegar a la pantalla. Sin clave ni cuenta, la app usa su ejemplo local. |
| **Amazon Cognito** | Tu cuenta (opcional) | Registro e inicio de sesión por correo en la demo; sesión solo en la pestaña. Sin cuenta, Safad es 100 % local. |
| **API Gateway v2** | La puerta de la copia en la nube | Rutas `/backup`, `/coach` y `/ai` con autorizador JWT, CORS solo para el origen de la demo y throttling por etapa. |
| **AWS Lambda** (Python) | Sincronizar y generar, con control | Deduce tu usuario del JWT (nunca viaja en el cuerpo): valida la copia (gzip ≤ 3 MiB), resuelve versiones con `409` si hubo otro cambio, cachea la IA por huella y topa el uso a **50 solicitudes/cuenta/día** de forma atómica. |
| **Amazon S3 + DynamoDB** | Tu copia, versionada | S3 privado guarda cada versión por usuario; DynamoDB guarda la versión vigente, la caché de IA y el contador de cuota — sin servidor que mantener y pagando por uso. |

**Seguridad y coste, en el código:** ningún secreto va en el repositorio ni en el navegador (solo el Client ID
público y el endpoint); los permisos IAM de `cloud/stack.mjs` están acotados por recurso (solo ese modelo de
Bedrock, solo esa tabla, solo ese bucket) y la pila conserva datos ante borrados. Detalle de cuentas en
[`docs/cuentas-aws.md`](docs/cuentas-aws.md) y del despliegue en [`docs/hackathon.md`](docs/hackathon.md).

## 💾 Tus datos

Los datos viven primero **en tu navegador** (IndexedDB): como invitado todo queda ahí y la app funciona sin
conexión ni servidor. En la [demo pública](https://preview-i5ux--safad-hackathon.amplify.app/) además puedes crear
una cuenta (Amazon Cognito): al iniciar sesión, una copia comprimida de tus materias, exámenes, temarios, datos
de Neural, configuración e historial de Pomodoro (máx. 3 MiB) se sincroniza con AWS — API Gateway y Lambda la
guardan en Amazon S3 por cuenta, con la versión controlada en DynamoDB — unos dos segundos después de cada cambio
y revisándola cada 20 s, para poder seguir en otro dispositivo. El temporizador en curso, los puntos de
restauración y los archivos originales **no** se suben. Detalle y límites: [`docs/cuentas-aws.md`](docs/cuentas-aws.md).
La web y `Safad.exe` son orígenes distintos con datos locales separados: para pasar de una a otra sin cuenta,
exporta en una e importa en la otra.

| Qué | Cómo | Protege de |
| :-- | :-- | :-- |
| **Exportar respaldo** (menú ≡) | Descarga `safad_backup_AAAA-MM-DD.safad.gz` con parciales, progreso, premios e historial completo. En pantallas táctiles abre «Compartir». | Todo, si guardas el archivo fuera del navegador |
| **Importar backup** | Acepta `.safad.gz` y los `.json` antiguos. Pide confirmación y se puede deshacer. | — |
| **Puntos de restauración** | Automáticos: uno al día y antes de importar, restaurar o borrar todo. | Errores tuyos. **No** si borras los datos del sitio |
| **Respaldo en disco** (Chrome y Edge de escritorio) | Vinculas un archivo y Safad lo mantiene al día. | Borrado de los datos del navegador |
| **Copia en la nube** (solo demo, con cuenta) | Al iniciar sesión, la copia se sube a AWS (S3 por cuenta, versión en DynamoDB) tras cada cambio. Al cerrar sesión queda tu copia local. | Cambio de dispositivo o navegador |

- Para vincular un respaldo que **ya tienes**, usa «Elegir un respaldo que ya tengo». Si usas «Crear un archivo
  nuevo» y eliges uno existente, el navegador lo vacía en el momento de elegirlo.
- Safad no escribe encima de un archivo con datos que no tienes aquí, o de otro origen, sin preguntarte.
- Tras reiniciar el navegador, o justo después de restaurar desde el archivo, puede quedar «en pausa»: pulsa
  «Reanudar» y acepta el permiso.
- Safari puede borrar los datos de un sitio que no visitas en varios días: guarda copias de vez en cuando.
- Lo que hay que probar a mano (selector de archivos, Firefox, Safari, teléfono):
  [`docs/verificacion-manual.md`](docs/verificacion-manual.md).
- No uses «Borrar datos del sitio» sin un respaldo.
- Si tus datos están en `localStorage`, se migran solos a IndexedDB. Esa copia se borra pasados 30 días y solo
  si ya hiciste al menos un respaldo.

---

# ⏳ Safad | Cuenta Atrás Interactiva para Parciales y Materias

Una aplicación web moderna, interactiva y de alto rendimiento con una interfaz **Dark Mode** pulida, diseñada especialmente para estudiantes universitarios y colegiales que necesitan visualizar en tiempo real **cuánto tiempo falta para cada parcial de cada materia**.

---

## ✨ Características Principales

1. **⏱️ Cuenta Atrás Interactiva en Tiempo Real**:
   - Ticker en vivo con visualización de **Días, Horas, Minutos y Segundos**.
   - Cálculo automático de urgencia con badges dinámicos:
     - 🔴 **¡Urgente! (<24 horas)** con animación pulsante.
     - 🟡 **Próximo (<3 días)**.
     - 🔵 **Esta semana (<7 días)**.
     - 🟢 **Con tiempo (>7 días)**.
   - Barra de progreso de tiempo transcurrido desde la creación del examen hasta la fecha fijada.

2. **🌌 Interfaz Dark Mode Elegante y Agradable**:
   - Paleta profunda basada en Slate/Zinc (`#080c14`) libre de fatiga visual.
   - Paneles con efecto Glassmorphism y desenfoque de fondo (*backdrop blur*).
   - Tipografía ultra nítida optimizada con fuentes *Plus Jakarta Sans* y *JetBrains Mono* (números tabulares fijos sin saltos de ancho).
   - Resplandor ambiental (*ambient glow*) sincronizado con el color de cada materia.

3. **🎯 Modo Zen / Enfoque en Pantalla Completa**:
   - Modo inmersivo pensado para dejar abierto en el portátil o tablet junto a tus apuntes mientras estudias.
   - Tipografía de reloj digital gigante y aura relajante. Salida rápida con tecla `ESC`.

4. **📚 Temario Interactivo por Parcial (Checklist de Estudio)**:
   - Añade los capítulos, fórmulas o temas clave que entrarán en el examen.
   - Marca casillas interactivas a medida que vas estudiando.
   - Visualización de porcentaje de preparación en tiempo real (ej. `3/5 temas - 60%`).

5. **🎧 Ambientes Acústicos de Estudio con Respaldo Científico**:
   - Generación en tiempo real con **Web Audio API** (100% nativo, offline, sin archivos de audio externos pesados).
   - Diseñados para potenciar la concentración, reducir el cortisol y evitar la fatiga acústica:
     - 🌊 **Ruido Marrón Cálido** (*Bloqueo de Distracciones*): Similar a una cascada lejana. Amortigua la hiperreactividad sensorial y ruidos súbitos (ampliamente respaldado para TDAH y mentes dispersas).
     - 🌧️ **Lluvia Suave en Ventana** (*Ruido Rosa & Serenidad*): Gotas rítmicas con brisa tenue. Fomenta respiración pausada y disminuye la activación de la amígdala.
     - ✨ **Cuenco Armónico (432 Hz)** (*Claridad & Estado de Flujo*): Acordes cálidos de quintas y octavas con micro-chorus suave. Estimula el sistema nervioso parasimpático disipando la ansiedad ante el examen.
     - 📖 **Biblioteca Universitaria** (*Efecto de Compañía*): Resonancia acústica de sala de lectura de madera. Basado en el estudio de Mehta et al. (Oxford) sobre cómo el ruido de fondo moderado estimula el pensamiento abstracto.
     - 🍃 **Viento en los Árboles** (*Restauración Cognitiva*): Brisa natural modulada. Basado en la *Teoría de la Restauración de la Atención* (Kaplan) para prevenir el agotamiento mental en sesiones largas.
   - Incluye control de volumen milimétrico y botón rápido de silenciado.

6. **📅 Exportación a Google Calendar y Apple Calendar (.ics)**:
   - Descarga automática de archivos estándar `.ics` con 1 clic para añadir el parcial, aula y temas a tu calendario personal con alerta 24h antes.

7. **🎉 Celebración de Aprobado / Completado**:
   - Efecto de confeti interactivo y arpegio de sonido armónico al marcar un parcial como rendido o aprobado.

8. **💾 Persistencia y Respaldos** (guía en [Tus datos](#-tus-datos)):
   - Guardado automático en la base de datos local del navegador (IndexedDB); los datos que estén en `localStorage` se migran solos la primera vez.
   - Si el navegador no permite abrir esa base y aún no se había migrado, Safad sigue funcionando como antes. Si ya se había migrado y la base falta o no abre, muestra una pantalla de recuperación sin escribir nada.
   - Si algún dato guardado se daña, Safad no lo sobrescribe: lo conserva intacto, guarda una copia en una clave `...__corrupt` y te avisa. Si no hay espacio para esa copia, deja de guardar esa sección (con un aviso fijo) antes que pisar el original.
   - Pide al navegador almacenamiento persistente para que no desaloje tus datos cuando falta espacio.
   - Respaldo comprimido `.safad.gz` con todo el historial, puntos de restauración con «Deshacer» y archivo vinculado en Chrome y Edge de escritorio. También importa respaldos `.json`.
   - Creador/editor interactivo con paleta de 7 colores temáticos y atajos de fecha (`+1 día`, `+3 días`, `+1 semana`, `+2 semanas`, `+1 mes`).

9. **📊 Calculadora de Ritmo de Estudio Diario & Carga Cruzada Multi-Materia**:
   - **🎯 Widget "¿Qué debería estudiar hoy?"**: Algoritmo de balanceo ponderado ($\text{Urgencia} = \frac{\text{Temas pendientes}}{\text{Días restantes}}$) que prioriza tus materias activas, asigna una cuota realista de horas para hoy y te indica el próximo tema concreto a abordar.
   - **✅ Check Interactivo de Temas en Tiempo Real**: Casillas de verificación interactivas integradas en "¿Qué estudiar hoy?", en el Timeline unificado y en el cronograma individual. Al marcar un tema como estudiado, la calculadora **libera inmediatamente horas de estudio** y recalcula la distribución diaria en todos los días del semestre.
   - **🚦 Semáforo de Carga Diaria (Heatmap de 7 Días)**: Riel interactivo que suma el esfuerzo de todas tus asignaturas para alertarte de días con sobrecarga (>4.5h o choque de exámenes). Incluye contador de temas completados y total de horas liberadas.
   - **📅 Timeline Unificado Multi-Materia**: Acordeón desplegable limpio que entrelaza cronológicamente las fechas meta de todos los temas de tus materias con pastillas de color distintivas y checkboxes directos.
   - **📘 Vista Individual Focalizada**: Selector de dificultad promedio por tema (1h a 4h por tema), cálculo de velocidad requerida (temas/día o días/tema), cronograma específico por examen y panel desplegable para revisar y desmarcar temas estudiados.
   - **Diseño Anti-Saturación**: Pestaña segmentada que permite alternar entre la visión global del semestre y el detalle de cada materia sin sobrecargar la pantalla.

10. **🎯 Simulador de Nota Mínima para Aprobar (Desglose Dinámico de Actividades)**:
    - **Desglose por Actividades Evaluadas (Recomendado)**: Añade cada entrega realizada (talleres, quices, proyectos) con su peso individual y nota obtenida.
    - **Cálculo Automático en Vivo**: Calcula de inmediato el porcentaje evaluado acumulado, los puntos asegurados de la materia y el promedio ponderado exacto sin necesidad de cálculos manuales.
    - **Plantillas Rápidas con 1 Clic**: Botones de acceso rápido para insertar entregas frecuentes (`+ Taller`, `+ Quiz`, `+ Parcial Previo`, `+ Laboratorio`, `+ Proyecto`, `+ Tareas`).
    - **Modo Rápido Alternable**: Interruptor para alternar entre el desglose detallado o el ingreso directo de un porcentaje y promedio consolidado si el campus virtual ya te lo da.
    - **Soporte Multiescala**: Escala 0 a 5.0 (Colombia/Latinoamérica), 0 a 10 (España/México/Argentina), 0 a 20 (Perú/Venezuela) y 0 a 100 (Porcentual).
    - **Ajuste Inteligente de Ponderación**: Botón rápido para autoajustar el peso de este examen al porcentaje restante del semestre.
    - **Medidor Visual de Dificultad**: Medidor tipo barra y badges de estado (*¡Aprobado con anticipación!*, *Muy alcanzable*, *Dificultad Moderada*, *¡Exigente!*, *Supera la nota máxima*).
    - **Persistencia**: Guarda la simulación y el desglose de actividades en cada parcial para tener el balance siempre al día.

11. **🔥 Temporizador Pomodoro Científico de Estado de Flow & Sistema de Recompensas (Neuro-Gamificación)**:
    - **6 Perfiles Científicamente Comprobados**:
      - 🍅 **Pomodoro Clásico (25/5/15)** (*Francesco Cirillo & Efecto Zeigarnik*): Reduce la energía de activación para vencer la procrastinación.
      - ⚡ **Regla 52/17 (Flow Óptimo)** (*Estudio empírico DeskTime / Draugiem Group*): Supera los ~18 min de rampa cognitiva y sostiene 34 min de Estado de Flow puro.
      - 🧠 **Ciclo Ultradiano 90/20** (*Nathaniel Kleitman BRAC & Dr. Andrew Huberman*): Alineado con el ciclo biológico humano de 90 min de acetilcolina y dopamina + 20 min de protocolo NSDR.
      - 🌊 **Bloque Académico 45/15** (*Csikszentmihalyi & Consolidación Hipocampal*): Óptimo para lectura densa y memorización activa (*Active Recall*).
      - 🚀 **Micro-Sprint de Arranque (15/3/10)** (*Inercia Cognitiva*): Cero fricción mental para días de agotamiento o bloqueo.
      - 🛠️ **100% Personalizable + Guardado de Perfiles Propios**: Ajusta libremente minutos de enfoque, pausa corta, pausa larga, bloques por ciclo, auto-inicio y guarda tus propios perfiles con nombre.
    - **Escudo de Protección de Flow (Overtime) & Monitor de Fase Neurocognitiva**:
      - Visualiza en tiempo real en qué fase cerebral te encuentras (*Fase 1: Calentamiento y Norepinefrina*, *Fase 2: Inmersión Alfa/Gamma*, *Fase 3: Sprint de Consolidación*).
      - El Escudo de Flow evita interrupciones bruscas al llegar a `00:00`, permitiéndote continuar en tiempo extra con bonificación si estás en plena concentración.
    - **Sistema Adictivo de Recompensas (Refuerzo de Razón Variable de Skinner)**:
      - **🎁 Cofres de Suministros Cognitivos**: Al completar cada bloque, abre un cofre con botín aleatorio (*Común*, *Raro*, *Épico* o *Legendario* con *Pity Timer* garantizado).
      - **🪙 Cristales de Flow, ⚡ XP, 15 Rangos Neurocognitivos y Multiplicador de Combo (`1.0x` a `2.75x MAX`)**.
      - **🦉 Santuario de Artefactos Coleccionables**: Desbloquea compañeros y reliquias que otorgan bonificaciones pasivas permanentes (+% XP, +% Cristales, +% Suerte).
      - **🍕 Tienda de Auto-Premios de la Vida Real**: Canjea tus Cristales por gustos reales o crea tus propios premios personalizados.
      - **🏆 Misiones Diarias y Medallero de 12 Trofeos Desbloqueables**.
    - **Coexistencia Total sin Conflictos**: Funciona de manera 100% independiente de las cuentas atrás de los parciales e incluye un **Mini-Widget Flotante** cuando cambias de pestaña mientras estudias.

---

## 🚀 Cómo Iniciar el Proyecto

### 1. Iniciar el servidor de desarrollo
En la terminal dentro de esta carpeta, ejecuta:

```bash
npm run dev
```

Abre en tu navegador [http://localhost:3040](http://localhost:3040).

### 2. Compilar para Producción
```bash
npm run build
```
La aplicación optimizada se compila en la carpeta `dist/`.

### 3. Previsualizar la versión compilada
```bash
npm run preview
```

---

## 🛠️ Tecnologías Utilizadas

- **React 19**
- **Vite 8**
- **Tailwind CSS v4**
- **Lucide Icons**
- **Canvas Confetti**
- **Web Audio API**
- **IndexedDB** ([`idb`](https://github.com/jakearchibald/idb)), Web Locks, BroadcastChannel, CompressionStream y File System Access API

---
