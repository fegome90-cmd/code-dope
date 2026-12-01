# Evidencia del PoC funcional

Fecha: 27 de noviembre de 2026. Base de implementación: `9ea7c8e66e0b8ca7a566c7a43b1801c3e0298759`.
La evidencia original pertenece al carril de investigación. El candidato de
integración incluye además el arreglo de policy `8665e7f`. El
[handoff](../HANDOFF-POC.md) conserva los límites del cierre.

## Resultados ejecutados

La tabla conserva los resultados históricos del 27 de noviembre de 2026.

| Comprobación | Resultado | Evidencia |
| --- | --- | --- |
| Instalación raíz con `npm ci` | PASS, exit 0, lockfile intacto | [Baseline actual](poc-baseline.json) |
| `sh research/capability-selection/verify.sh` | PASS del procedimiento, exit 0 | [Recibo del coordinador](poc-verification.json) |
| Pruebas nuevas del PoC | 30/30 PASS | 25 integración, 3 CLI y 2 de observación de carga |
| Pruebas originales v3 | 55/55 PASS | Mismos archivos y expectativas |
| Paridad cfworker real con Draft7 de Python | 220/220 PASS | 15 aceptados, 205 rechazados |
| Typecheck PoC y contractual | PASS, ambos exit 0 | TypeScript 5.9.3; PoC contra dependencias reales |
| Gate del fixture histórico de policy | FAIL, 0/5 PASS, exit 1 | Resultado histórico; cinco rechazos fallidos, no convertidos en éxito |
| Policy del snapshot original del PoC | FAIL, 0/5 PASS, exit 1 | Resultado histórico; no es el gate vigente de ANCLA |
| Copia temporal con parche experimental | 55/55 positivos y 5/5 regresiones PASS | Sin modificar policy ni fixtures originales |
| `npm run test:all` sobre el candidato | PASS, exit 0 | 177 JS, 5 Python, 5 infraestructura, 1 consumidor del paquete, tipos y `dist` |
| Secretos y rutas reservadas del índice | PASS, exit 0 | `bash scripts/check-secrets.sh staged`, Gitleaks 8.30.1 |
| UTF-8, enlaces locales y diff | PASS, exit 0 | 24 documentos y `git diff --cached --check` |
| Revisión independiente y recheck | PASS acotado | [Un P1 reproducido, corregido y revisado de nuevo](review.json) |
| Consumo por agente real | PASS para dos tareas; rechazo nativo esperado | [Solicitudes y resultados completos](agent-consumption.json) |
| Native real | NOT_VERIFIED | Adaptador contractual simulado; ningún host nativo acreditado |

Los recibos históricos conservan su cronología y alcance: el fixture histórico
obtuvo 0/5; la base histórica posterior `08c1854`, 4/5; y el candidato anterior
con el arreglo `8665e7f`, 5/5. Por separado, el gate vigente dio 5/5 en el
snapshot fijado que se verificó antes de esta entrega. Ese 5/5 no se ejecutó
contra un candidato nuevo. El rojo esperado del fixture histórico se valida
como exit 1 con cinco pruebas y cinco fallos `policy fail-closed:`. El gate vigente se
difiere para que terminen las comprobaciones independientes; si falla, `verify.mjs`
registra un recibo FAIL y termina con exit 1 después de esas comprobaciones. Los
recibos versionados no se reescriben.

El typecheck del PoC usa `skipLibCheck: true` y no comprueba todos los internos de
las declaraciones de terceros. El typecheck contractual conserva `skipLibCheck: false`
y el contrato Cloudflare fijado. Ninguno sustituye las pruebas de ejecución.

## Criterios de aceptación

| ID | Estado | Resultado observado |
| --- | --- | --- |
| P01 | PASS | OFF devuelve 13 con la policy actual y una llamada auditada; sin sandbox |
| P02 | PASS | ON devuelve 13 mediante worker y QuickJS reales con el mismo catálogo |
| P03 | PASS acotado | Un agente nuevo descubre y elige direct para una llamada y worker para composición; evidencia separada del resolver |
| P04 | PASS | JSON inválido, campos de autoridad y combinaciones incompatibles se rechazan antes de cargar ejecución local |
| P05 | PASS | Native ausente devuelve UNAVAILABLE, sin fallback |
| P06 | PASS | Pool instalado pero no concedido devuelve DENIED; AUTO no amplía un modo obligatorio OFF |
| P07 | PASS | Direct y worker deniegan escritura sin aprobación; cero llamadas host de escritura |
| P08 | PASS con límite declarado | Observación real de módulos, WASM y threads; la fábrica carga constructores de las tres rutas locales |
| P09 | PASS | Mismos inputs y versiones conservan el mismo plan; el recibo usa la revisión efectiva del dispatch |
| P10 | PASS | Revocación mientras carga el adaptador impide invocar la herramienta |
| P11 | PASS | Timeout de escritura produce unknown y una sola invocación; no hay retry automático |
| P12 | PASS | Auditoría local y host con telemetría mínima; fallos de sinks, executor y cleanup preservan evidencia |
| P13 | PASS | Las dos rutas mantienen colisiones, nombres exactos y validación de la policy |
| P14 | PASS | El validador instalado supera los 220 casos del esquema sin otro guard de forma de producción |
| P15 | PASS | Suites originales y gates generales pasan; pruebas protegidas y núcleo intactos |

Los conteos describen los casos ejecutados, no una cobertura exhaustiva ni una
certificación de seguridad. P03 acredita este consumidor sintético de CLI en
esta sesión. No acredita todos los agentes, hosts o plugins.

## Observación de carga

[lazy-loading.test.mjs](../tests/poc/lazy-loading.test.mjs) ejecuta cada escenario
en un proceso nuevo. [observe-loads.mjs](../tests/poc/observe-loads.mjs) registra
source cargado, construcción real de Workers y APIs de WebAssembly. Sus wrappers
delegan a las implementaciones originales y viven sólo en fixtures de prueba.

| Camino | Módulos locales de ejecución | Workers | WASM de QuickJS |
| --- | --- | --- | --- |
| Import, resolve y OFF | 0 | 0 | 0 |
| Native simulado, configuración inválida y rechazo de ruta | 0 | 0 | 0 |
| Fábrica local y constructor de worker, sin execute | Constructores de ejecutores cargados | 0 | 0 |
| Worker real | Carga observada en padre y thread | 1 | Inicialización observada en el thread, ninguna en el padre |

Amaro, usado por Node para quitar tipos TypeScript, tiene su propio WASM. Se
distingue por procedencia del stack y no se contabiliza como QuickJS. La prueba
no cuenta cada objeto interno QuickJSRuntime, no acredita ausencia de dependencias
instaladas y no mide memoria, rendimiento ni aislamiento de sistema operativo.

## Métodos y revisión

Se recuperaron instrucciones reales de Superpowers 7.0.1, pstack
0.15.15-chatgpt.10 y Hardening Loop 0.1.2. EGM se recuperó de la fuente
`google/elephant-goldfish-model`, commit `46933754e63c0424daa9c270d7e0734245d79560`.
No se instaló un runtime MCP de esos métodos. Un worker implementó el PoC; el
coordinador reejecutó su verificación y los gates, y otro agente consumió el CLI.

Los ciclos RED → GREEN incluyeron pérdida de auditoría ante fallo nativo,
recibo obsoleto, fallo de cleanup del pool y mensaje de error vacío. La revisión
independiente del diff completo encontró además una carrera: retirar o reemplazar
el adaptador native durante una escritura iniciada perdía el recibo o atribuía
metadatos del reemplazo. Se reprodujo en RED, se capturó el adaptador invocado y se
añadió una regresión para ambos casos. Otro revisor con contexto nuevo confirmó
GREEN y terminó sin hallazgos materiales pendientes.

El [recibo de revisión](review.json) conserva alcance, comandos, resultados y
hashes finales. Los logs brutos permanecen fuera de Git por contener rutas de
máquina. No se declara FULL_EVAL ni diversidad de modelos; un contexto de
conversación nuevo no implica aislamiento del sistema de archivos.

## Límites que permanecen

- El resultado 5/5 de la policy actual cubre sólo estos casos fail-closed; no
  acredita aptitud para producción ni reemplaza la revisión del mantenedor.
- Native real, OpenCode y UTCP permanecen NOT_VERIFIED en esta etapa.
- Los presupuestos de policy son por ejecución. No existe un presupuesto de tarea
  acumulado entre llamadas directas independientes.
- Una escritura iniciada puede terminar después del timeout. La auditoría unknown
  no indica cancelación confirmada.
- Pool conserva el riesgo nativo histórico y no recibe validación de carga sostenida.
- El entrypoint raíz no cambia. La ausencia de carga demostrada corresponde a la
  API estrecha de este PoC, no a todos los imports actuales del paquete.

El STOP GATE se cumple con el candidato funcional y su evidencia. La siguiente
etapa requiere revisión del mantenedor; no se autoriza merge, promoción o publicación.

## Evidencia ANCLA de rendimiento en snapshot previo (T1)

Esta sección complementa la evidencia funcional anterior; no modifica su
resultado ni atribuye nuevas mediciones al candidato documental actual. El
snapshot de `developer` fijado fue `f6e4024e9154cc5e2f547f1b13d1d1a17459c4ee`;
el fixture histórico fue `ecb5030301b38d28e9929ce0953f48f43317db82`. Sus árboles
coinciden (`9ee02cb4aeedca77658445de9dfa55fdda200068`), aunque los commits son
distintos.

La identidad de la fuente se comprobó por separado: el bundle
`evidencia-ancla.tar.gz` tiene SHA-256
`2739efd9b4fa0d9881c4b42b288c779a87272aaf4201636b7f92d9ee824c557a`; el miembro
`ANCLA-RESULTADOS.md` tiene SHA-256
`44b1f01c5564ad23f29c43854884d2d0f779b0e0af487ccfb17de272c5f340bf`, igual al
archivo cotejado. Se verificó además el hash del miembro extraído sin escribirlo
al worktree. Estos hashes identifican artefactos; no hacen que las mediciones
sean reproducibles desde los scripts del PoC versionados.

### P0 — Factorial bloqueado

Se midieron 32 bloques, con 8 calentamientos, conexiones persistentes y orden
balanceado; no se solaparon brazos. La auditoría consulta objetos Git de contenido fijo
del fixture, no `HEAD` ni el worktree. A/B hacen tres llamadas MCP directas en
paralelo; C/D hacen una llamada MCP que compone las mismas tres lecturas. Git
sincrónico serializa procesos; Git asíncrono permite hasta tres invocaciones del
lote en vuelo. Timeout, buffer, argumentos, clasificación y guardas de solo
lectura se mantuvieron. `guardFns` protege DIRECT y `withPolicy` protege WORKER;
cada brazo registra una auditoría por operación aceptada.

| Brazo | Ruta | Git | Mediana ms | IQR ms | p95 ms | n |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| A | DIRECT | Síncrono | 36.00 | 3.96 | 39.92 | 32 |
| B | DIRECT | Asíncrono | 16.29 | 1.51 | 19.79 | 32 |
| C | WORKER / Code Mode | Síncrono | 82.73 | 2.67 | 87.86 | 32 |
| D | WORKER / Code Mode | Asíncrono | 61.85 | 2.01 | 66.06 | 32 |

| Contraste pareado | Mediana ms | Q1–Q3 ms | p95 ms | Signo + / − |
| --- | ---: | ---: | ---: | ---: |
| C − A: WORKER, Git igualado síncrono | +46.26 | +45.18 a +47.76 | +49.43 | 32 / 0 |
| D − B: WORKER, Git igualado asíncrono | +45.80 | +44.46 a +46.97 | +49.09 | 32 / 0 |
| B − A: asincronía del consumidor DIRECT | −19.57 | −20.38 a −18.61 | −16.81 | 0 / 32 |
| D − C: asincronía del consumidor WORKER | −20.57 | −21.50 a −18.99 | −15.98 | 0 / 32 |

El camino WORKER fue +46,26/+45,80 ms más lento que DIRECT con Git igualado.
El ahorro de −19,57/−20,57 ms proviene de Git asíncrono en el consumidor, no
de una aceleración del sandbox. La brecha incluye el camino Code Mode de este
cliente; no es el coste aislado de QuickJS ni una regla general de selección.
La interacción entre ruta y asincronía fue −0.59 ms de mediana, con signos
mixtos (13/19); no prueba igualdad general. Ambas series tuvieron 40/40 bloques
equivalentes, cero fallos y cero timeouts.

Los presupuestos siguen siendo distintos: DIRECT limita llamadas por solicitud
y WORKER por programa; no se acreditó presupuesto equivalente por tarea. La
paridad de auditoría es incompleta: algunas denegaciones directas se rechazan en
catálogo/esquema antes del guard y no llegan a ese sink (0 registros de
denegación), mientras Code Mode registró 2. Se probó cancelación de un handler
que coopera con `AbortSignal`, no la cancelación de un proceso Git real ya
lanzado ni el rollback de efectos externos.

### Carga

Cada brazo tuvo cuatro ventanas persistentes de 24 lotes (seis oleadas de cuatro
simultáneos), con calentamiento separado y orden balanceado. Latencias y tasas
son medianas por ventana; p95 es la mediana de p95 de ventana, no una cola de
producción. CPU es tiempo usuario+sistema del servidor por 24 lotes, incluye
workers y excluye hijos Git. RSS es el pico del servidor, no del árbol completo;
el máximo incluye conexión/calentamiento.

| Brazo | Lotes/s | p95 lote ms | CPU ms/24 lotes | Pico RSS MiB | Pico Git/worker |
| --- | ---: | ---: | ---: | ---: | ---: |
| A — DIRECT/Git sync | 30.22 | 138.37 | 58.02 | 80.22 | 1 / 0 |
| B — DIRECT/Git async | 169.67 | 23.78 | 68.46 | 81.63 | 12 / 0 |
| C — WORKER/Git sync | 21.39 | 191.46 | 1,793.61 | 190.86 | 1 / 5 |
| D — WORKER/Git async | 52.95 | 77.37 | 1,850.69 | 193.20 | 12 / 5 |

Los 384/384 lotes fueron equivalentes, sin timeout; Git y workers iniciados
finalizaron. C/D llegaron a cinco workers vivos con cuatro lotes cliente en
vuelo; la respuesta no espera su salida. Git asíncrono llegó a 12 procesos
activos. Esto describe solo la concurrencia ensayada y no autoriza elevar límites.
El cierre drenó el trabajo pendiente; no se midió RSS residual ni se probó ausencia
de fugas.

### P1 — Perfil de un worker desechable

El perfil usa 32 comparaciones emparejadas y 8 calentamientos, con marcas monotónicas por proceso y
calibración causal de reloj 64/64 mensajes. `online` mide la recepción de ese
evento en el padre, no que QuickJS esté listo; no se restaron marcas de relojes
distintos. Los intervalos son medianas por ejecución; p95 es descriptivo.

| Intervalo observado | Mediana ms | p95 ms |
| --- | ---: | ---: |
| Crear worker → inicio de aplicación (pareado) | 26.17 | 35.71 |
| Crear worker → `online` recibido | 16.29 | 21.02 |
| `online` → inicio de aplicación | 10.02 | 14.69 |
| Inicio aplicación → inicio WASM | 0.40 | 0.62 |
| Solicitud módulo → WASM listo | 4.20 | 7.87 |
| Runtime, límites y contexto | 2.23 | 2.99 |
| Bindings / preludios | 0.61 / 8.60 | 0.81 / 11.94 |
| Guest de pared (incluye espera de herramientas) | 20.82 | 28.54 |
| Creación → resolver en ejecutor | 66.53 | 91.85 |
| `terminate` solicitado → `exit` | 0.78 | 1.00 |
| Creación → `exit` | 67.29 | 92.77 |

El procesamiento de host, Git y clonado tuvo 18.00 ms de mediana en la llamada
más lenta de cada par. El guest de pared no es CPU, y las fases se solapan; no
deben sumarse como coste serial. Para medir el coste de las marcas, se comparó
el worker instrumentado (`P`) con el mismo worker sin instrumentar (`D`), ambos
con Git asíncrono. Para el tiempo total de la consulta, `P−D` tuvo una mediana
de −0.32 ms, IQR de 5.08 ms y p95 de +15.38 ms: `P` fue más lento en 15
comparaciones y más rápido en 17. Esto no demuestra sobrecoste cero ni una mejora.
La salida de Node tras la terminación solicitada fue código 1 en 40/40; no es
el incidente nativo 139.

### P2 y decisión acotada

**P2: NOT_VERIFIED para el snapshot/experimento T1.** En ese ensayo no hubo
inferencias ni usage real; no se infieren tokens de bytes, llamadas o tiempo.
Un canary T4 posterior sí midió inferencia y usage en una única celda sintética,
pero no completó una matriz ni estableció un punto de equilibrio general. Sus
condiciones y límites están en la sección T3–T5 siguiente.

La evidencia permite **GO solo** para la tarea fija, autorizada, de solo lectura
y el consumidor acotado medidos; usar DIRECT cuando ya exista una operación
autorizada que cubra esa tarea, y Git asíncrono únicamente bajo la concurrencia
ensayada. No constituye regla AUTO, generalización de rendimiento ni cambio del
núcleo. El experimento T1 no resolvió estas brechas; T3 comprobó denegación
simétrica para la misma herramienta registrada sin grant. AUTO y cualquier
cambio del núcleo se aplazan hasta acordar cobertura equivalente por frontera y
presupuesto por tarea, y verificar la cancelación requerida fuera del handler
asíncrono cooperativo; T3 no midió Git síncrono ni rollback. `pool` sigue opt-in;
`exit 139` permanece NOT_VERIFIED.

## T3–T5 — paridad, canary y cierre

### T3 — paridad de rutas

En el snapshot `f6e4024e9154cc5e2f547f1b13d1d1a17459c4ee`, con Node 24.15.0 y
Git 2.56.0, T3 se reprodujo dos veces y produjo JSON idénticos. Las pruebas de
autoridad dieron 21/21; ante revocación, contexto obsoleto o modo incompatible
hubo cero despacho y cero fallback.

Con máximo nominal 2, DIRECT admitió 3/3 solicitudes individuales y WORKER 2/3
operaciones dentro de un programa: no es el mismo presupuesto por tarea. Para
la misma herramienta registrada sin grant, ambos rechazaron sin invocarla y
produjeron un registro de denegación en el sink y otro en el recibo. Las
diferencias anteriores de 0 frente a 1/2 registros comparaban rechazos en la
frontera de catálogo/esquema con rechazos de policy, no distinto comportamiento
del mismo guard.

En el fixture MCP in-memory, `git hash-object --stdin` se ejecutó sin `-w`. Un
handler asíncrono cooperativo propagó el abort y se observó la salida `SIGTERM`
del proceso en ambos brazos. No se afirma el orden entre esa salida y el
rechazo de la espera del cliente; no se midieron Git síncrono ni rollback. Se
conservó un resultado parcial sintético no vacío ante fallo.

### T4 — canary acotado

Una celda sintética pequeña sin ruido, dos lecturas independientes y orden
A–B–D–C: Luna 6.0 (`openai-codex/gpt-6-luna`), Pi SDK 1.7.0, SSE y razonamiento
`low`. Hubo 4/4 respuestas correctas, 9 solicitudes y 9 respuestas observadas,
con usage en 9 turnos; cero reintentos. El SDK reportó 2.411 tokens (2.230 de
entrada, 181 de salida y 0 de caché reportados).

| Brazo | Latencia total (s) | Tokens | Turnos | MCP / host |
|---|---:|---:|---:|---:|
| A — DIRECT secuencial | 3,261 | 827 | 3 | 2 / 2 |
| B — DIRECT paralelo | 2,621 | 591 | 2 | 2 / 2 |
| C — DIRECT agregador | 2,007 | 490 | 2 | 1 / 2 |
| D — WORKER desechable | 1,880 | 503 | 2 | 1 / 2 |

En esta única observación, D frente a C fue −127 ms y +13 tokens; no demuestra
causalidad ni un ganador general. D llamó una fachada con un programa fijo: no
se midió código generado. No hubo réplicas ni rotación de orden, y existe
variabilidad del proveedor. C es un control de investigación, no una API nueva.
Solo se ejecutó la prueba inicial autorizada: no se completó una matriz ni se
estimó un punto de equilibrio general.

### T5 — disposición

- **NO_GO:** no intercambiar DIRECT y WORKER con el contrato actual.
- **DEFER:** una regla futura acotada requiere acordar presupuesto por tarea,
  cobertura por frontera y cancelación requerida; después, medir una clase
  concreta frente al mejor DIRECT autorizado y a calidad equivalente.
- **GO local conservado:** Git asíncrono en el consumidor acotado y DIRECT para
  la tarea fija ya autorizada; no se generalizan a una regla AUTO.
- No cambiar núcleo, selector, defaults ni policy, ni promover. P2 general y
  el incidente de pool `exit 139` siguen NOT_VERIFIED; pool permanece opt-in.

#### Identidad del paquete T3–T5

El paquete local de evidencia T3–T5 se identifica con SHA-256
`50ce4af4ebd2651aabfe3df956b6b405b4a6689eb135c0a46cb2a14791e46ac4`. Es distinto
del bundle histórico de ANCLA documentado en P0/T1; el hash no implica
disponibilidad pública.

### Identidad y reproducción

Para cotejar la procedencia si se dispone del bundle, verificar por separado el
SHA-256 del archivo `evidencia-ancla.tar.gz` y del miembro `ANCLA-RESULTADOS.md`;
el hash del miembro coincide con el archivo Markdown cotejado. Los scripts y
recetas versionados de este directorio corresponden al PoC funcional, no a la
corrida factorial ANCLA. No se declara que `verify.sh` reproduzca estas métricas,
ni se inventa un localizador externo para hacerlo.

El STOP GATE del PoC funcional sigue requiriendo revisión del mantenedor; esta
evidencia documental no autoriza merge, promoción ni publicación.
