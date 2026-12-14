# code-dope — biblioteca reutilizable de Code Mode

Biblioteca experimental para que agentes, plugins y servidores MCP ejecuten **Code Mode** (el modelo escribe un programa que llama varias herramientas) sin reescribir cada vez el sandbox, las políticas ni los patrones.

- **Nivel 1. Hosts con Code Mode nativo** (Cloudflare, Claude PTC): helpers y recipes que se pegan en el código. Ver `src/sandbox/helpers.js` y `snippets/ptc_helpers.py`.
- **Nivel 2. Plugins y servidores MCP**: `createCodeModeMcpServer`, `createSearchExecuteMcpServer`, `createCodeRunner`, `withPolicy`, recipes.
- **Nivel 3. Hosts sin Code Mode** (Node): `WorkerExecutor` (por defecto: worker thread desechable con QuickJS-WASM dentro), `PooledWorkerExecutor` (`isolation: "pool"`: workers precalentados y reutilizados) y `QuickJSExecutor` (inline). Los tres implementan el contrato `Executor` de `@cloudflare/codemode`.

Para buscar un patrón según la tarea, ver **[`catalog/patterns.json`](catalog/patterns.json)** (índice para agentes).

![Code Dope](assets/readme/hero.svg)

![Resumen del paquete](assets/readme/status-badge.svg)

<!-- AUTO:STATUS:START -->
| Field | Value |
| --- | --- |
| Package version | `v0.1.0` |
| Node.js Target | `>=22.18 (.node-version: 24)` |
| Files | 20 src · 5 examples/snippets · 19 test files · 15 scripts |
| Last non-sync commit | `f7894ab` (2026-12-13) |
| Core Library | Included in this tree |
<!-- AUTO:STATUS:END -->

## Instalación

Node ≥ 22.18. En desarrollo se ejecutan las fuentes TS por type stripping; los consumidores cargan JavaScript y declaraciones desde `dist/`, incluido en Git.

```bash
git clone https://github.com/fegome90-cmd/code-dope.git
cd code-dope
git switch --detach origin/developer  # para verificar el código integrado
npm ci
npm run test:all      # deriva de dist + JS + Python + tipos + instalación del paquete
```

Desde otro proyecto, fija un tag o commit que incluya `dist/`:

```bash
npm install 'git+ssh://git@github.com/fegome90-cmd/code-dope.git#<tag-o-commit>'
```

Importa `code-dope` o `code-dope/mcp`. No hay `prepare` ni compilación al instalar; el paquete no requiere permitir scripts de build en npm, pnpm o Bun. La instalación del tarball con npm se verifica en `test:pkg`; npm y pnpm desde Git tienen evidencia del prototipo D1, y Bun queda pendiente de ejecución directa. La autenticación de Git depende del acceso al repositorio.

Tras modificar `src/`, ejecuta `npm run build` y agrega `src/` y `dist/` al mismo commit. `check:dist` reconstruye con TypeScript 5.9.3 y exige que `dist/` coincida con el índice de Git y no contenga archivos sin versionar; agrega el build actualizado al índice antes de la verificación previa al commit. `test:pkg` instala un tarball en un directorio temporal y prueba inline, worker, pool y consumo TypeScript.

Para usar `code-dope/mcp`, instala también sus dependencias en el consumidor con `npm install @modelcontextprotocol/sdk@^1.25.0 zod@^4`. Para el núcleo basta el paquete base.

Los archivos de pruebas se ejecutan uno a uno para que las pruebas de carga de CPU y memoria no agoten los plazos de otros procesos. Se conserva el paralelismo de cada escenario. La suite de seguridad de fase 3 usa las entradas públicas del paquete recién compilado para medir los plazos del worker sobre el JavaScript distribuido.

## Uso rápido

### Servidor MCP: envolver un servidor existente en una herramienta `code`

```ts
import { createCodeModeMcpServer } from "code-dope/mcp";
const server = await createCodeModeMcpServer({
  upstream: myMcpServer,                       // McpServer con tus herramientas
  policy: {
    read: ["list_orders", "get_customer"],     // sin efectos
    write: ["update_order"],                   // requieren approve()
    approve: async ({ tool, args }) => askHuman(tool, args),
    maxCalls: 50,
    audit: (r) => log(r),
  },
});
await server.connect(new StdioServerTransport());
```

El adaptador registra `code` directamente. Su descripción ofrece tipos y un ejemplo solo para las herramientas clasificadas por la política y no denegadas. Con catálogos grandes conviene `createSearchExecuteMcpServer`, que expone `search_tools` + `execute` y solo entrega los tipos de las herramientas encontradas.

`code` entrega resultados como texto JSON (o `undefined` si no hay resultado) y limita las respuestas a 24 000 caracteres, incluido el marcador de truncamiento. Si necesitas JSON completo, filtra o pagina antes de devolver el resultado.

Ambos adaptadores mantienen una sola conexión con el upstream y leen todas las páginas del catálogo, conservando la validación de `outputSchema` y los requisitos de ejecución por tareas. Un cursor repetido falla durante la construcción. Entrega un upstream todavía sin conectar; si ya tiene una conexión, el adaptador la rechaza y la deja intacta. Al cerrar el adaptador o desconectar su consumidor se cierran su conexión y cualquier pool creado internamente. Un `executor` suministrado por el caller sigue siendo responsabilidad del caller. `await server.close()` espera la limpieza; también se limpia si falla la inicialización.

En MCP y en catálogos planos pasados a `withPolicy`, una regla que coincide con el nombre de una herramienta con puntos necesita el prefijo `codemode.`, por ejemplo, `codemode.catalog.lookup`. Un prefijo desconocido en esa regla se rechaza antes de ejecutar código. Los catálogos con proveedores explícitos conservan sus reglas por proveedor.

### Plugin con herramientas propias (sin MCP)

```ts
import { createCodeRunner, paginatedFilter } from "code-dope";
const runner = createCodeRunner({ tools: { notes: { list_notes, archive_note } },
  policy: { read: ["list_notes"], write: ["archive_note"], approve } });
const r = await runner.run(paginatedFilter.build({ namespace: "notes", listTool: "list_notes", cursorArg: "offset", where: { tag: "ideas" } }));
// r.result, r.error, r.logs, r.audit
```

Llama a `await runner.close()` para liberar limpiamente los workers cuando uses `isolation: "pool"`. `close()` es idempotente y marca el runner como cerrado (las llamadas posteriores a `run()` devuelven `"CodeRunner is closed"`); bajo `isolation: "worker"` o `"inline"` no cancela ejecuciones ya en curso.

Ejemplo completo en `examples/plugin-consumer/` (`npm run example:plugin`). Cliente MCP real por stdio en `examples/mcp-client/` (`npm run example:mcp`).

### Dentro del sandbox

```js
async () => {
  const all = await helpers.paginate((cursor) => codemode.list_orders(cursor == null ? {} : { cursor }));
  return helpers.summarize(helpers.pick(helpers.where(all.items, { status: "pending" }), ["id", "total"]));
}
```

## Garantías de seguridad (y sus límites)

- El código del modelo corre en QuickJS-WASM: sin `require`, `process`, `fetch`, fs, timers ni red. Por el puente solo cruzan strings JSON; ningún objeto del host entra al guest. Verificado en `tests/executor.test.ts` y en la revisión independiente.
- Por defecto (`isolation: "worker"`) cada ejecución usa un worker thread nuevo, con `env` vacío y límite de heap V8. Un bucle de CPU no bloquea el host y un watchdog puede terminar el worker. `isolation: "pool"` reutiliza workers precalentados (p50 2,74 ms en este bench): cada ejecución recibe un runtime y contexto QuickJS nuevos, pero comparte el módulo WASM cargado. El worker se descarta tras **cualquier** ejecución con error y tras `maxUses` (100) usos. Con `prewarm: true`, el reemplazo comienza a calentarse al reciclar; `stats.warming` cuenta los slots todavía sin señal de disponibilidad. El reaping por `idleMs` no crea reemplazos. Los workers ociosos no retienen el proceso; `close()` detiene el pool. `isolation: "inline"` midió p50 2,44 ms, pero un bucle bloquea el event loop hasta el deadline.
- Límites: timeout de reloj (incluye la espera de herramientas), interrupción de CPU, memoria, stack, logs, llamadas en vuelo y tamaño y profundidad del resultado.
- La policy envuelve las funciones host **antes** de que el sandbox las vea, así que el código no puede saltarse la allowlist, las aprobaciones, la validación ni el presupuesto. Es fail-closed: una herramienta sin clasificar se deniega, y una escritura sin `approve` también. Sin colisión, los nombres se comparan sanitizados (`delete-user` = `delete_user`). Si coexisten variantes con el mismo sanitizado, `read`, `write` y `validate` requieren el nombre exacto: `"*"` no sustituye esa clasificación explícita. `deny` sigue denegando todas las variantes sanitizadas. Ambos servidores MCP omiten de los tipos y la descripción las variantes que colisionan y no están permitidas; las admitidas se anuncian por su nombre exacto. Un nombre sin punto aplica a todos los proveedores; `proveedor.tool` aplica sólo a ese proveedor en allowlists, deny y validadores. Si el nombre real contiene un punto, usa `proveedor.nombre.con.punto`. Caller, validador y aprobador no pueden mutar la copia privada que recibe la herramienta: cada hook recibe su propia copia. Si una llamada vence por timeout, su efecto puede igual completarse (queda auditada como `outcome: "unknown"`), así que las herramientas de escritura deberían ser idempotentes.
- `withPolicy` cierra los permisos al terminar `execute`, tanto en inline como en worker y pool: una aprobación tardía no puede iniciar una herramienta. El aprobador recibe `signal`, que se aborta al cierre. Las llamadas que ya empezaron pueden completarse; si su registro se emite después del cierre lleva `afterExecutionEnd: true`. `guardFns` usado por separado no conoce ese ciclo de vida y sus guards permanecen abiertos.
- Si el sink de auditoría lanza o rechaza una promesa, se conserva el resultado real de la herramienta o la denegación original. El sink debe manejar sus errores de entrega; la biblioteca no garantiza auditoría durable. Los logs guest se entregan con el resultado normal del worker: un crash o una terminación forzada puede perderlos y devolver `logs: []`.
- Las credenciales viven solo en las funciones host.
- **Límites:** QuickJS-emscripten no está auditado (lo dice su propio autor). Un worker thread comparte proceso con el host, así que no es un límite de SO. El primer intento de carga sostenida terminó con un **fallo nativo del proceso (`Segmentation fault`, exit 139)**; un segundo intento completó la carga, pero la causa sigue sin determinarse. Para código hostil, ejecuta el servidor además en un proceso o contenedor de bajo privilegio. El texto que devuelven las herramientas puede traer prompt injection: la descripción de la herramienta lo advierte al modelo, pero no se filtra. Evidencia y límites en [RESEARCH.md](RESEARCH.md) §5 y §8 y [bench/SOAK.json](bench/SOAK.json).

![Arquitectura de Code Dope](assets/readme/architecture.svg)

## Benchmark (`npm run bench`, datos sintéticos, MCP en memoria)

Resultados de [bench/RESULTS.json](bench/RESULTS.json). Los turnos y el contexto se estiman con un guion fijo.

<!-- AUTO:BENCHMARKS:START -->
Measured on Node `v24.22.3` (20 runs, `2026-11-26T12:43:13.995Z`) — pending orders of gold-tier customers -> ids, totals, sum (synthetic data, in-memory MCP):

| Metric | Baseline (tool-by-tool) | Code Mode | Source |
| --- | --- | --- | --- |
| Tool invocations | 5 | 5 | Measured |
| Tool output chars reaching model | 4,402 | 854 (**-80.6%**) | Measured |
| Tool definition chars | 928 | 2,436 | Measured |
| Scripted code chars | — | 721 | Measured |
| Median wall-clock (ms) | 0.43 ms | 61.53 ms (worker) / 2.44 ms (inline) | Measured |
| Partial failure handling | 1 error (+1 extra turn) | `complete: false`, 10 partial orders, 1 failed | Measured |
| Model turns | 6 (seq) / 4 (parallel) | 2 | Derived (scripted) |
| Cumulative context chars estimate | 25,470 | 6,447 | Derived (scripted) |

**Pattern Catalog (`catalog/patterns.json`, v0.1.0):** 15 indexed patterns (L1: 6 · L2: 8 · L3: 1).

**Not verified in synthetic bench:** real input/output tokens (no tokenizer or model in the loop; chars/4 is only a rough proxy); model latency; whether a model writes the candidate code unaided; behaviour over real network MCP servers.
<!-- AUTO:BENCHMARKS:END -->

| Ejecutor / condición | p50 (ms) | p95 (ms) |
|---|---:|---:|
| Baseline: llamadas individuales | 0,43 | 0,91 |
| Worker efímero | 61,53 | 87,29 |
| Pool caliente | 2,74 | 5,88 |
| Pool tras error, con 150 ms de margen para el reemplazo | 6,07 | 7,94 |
| Pool en frío, `prewarm: false` | 50,92 | 53,81 |
| Inline | 2,44 | 4,64 |

El margen de 150 ms del caso tras error queda fuera del intervalo medido. El caso frío crea un pool nuevo por muestra e incluye el arranque en `execute`. Las cifras describen esta máquina y esta carga; no son una promesa de latencia. Code Mode mantuvo las 5 llamadas externas y redujo el volumen enviado al modelo. El ahorro de turnos se deriva del script; tokens reales, tiempo del modelo y calidad del código generado siguen **NOT_VERIFIED**.

Con las mismas 83 herramientas sintéticas habilitadas en ambos adaptadores, el test de discovery midió 39 757 → 1 710 caracteres de `listTools`: **23,25×**, con umbral de regresión de 20×. No es una medición de tokens.

### Carga sostenida (`node bench/soak.ts`)

Este bench es informativo y queda fuera de `test:all`. El segundo intento completó 5 000 ejecuciones por configuración, pool de tamaño 2, con 90 % OK, 5 % throw y 5 % timeout. Cada configuración terminó con 0 resultados inesperados y 502 workers creados. Las métricas completas y el primer intento fallido quedan en [bench/SOAK.json](bench/SOAK.json).

| `maxUses` | RSS final / primer tramo | p95 final / primer tramo | Alertas de tendencia |
|---|---:|---:|---|
| 100 | 1,162× | 0,847× | Ninguna |
| 1 000 | 1,023× | 1,126× | Ninguna |

Los umbrales son RSS > 1,5× o p95 > 2×. El primer intento terminó con exit 139 antes de emitir una ventana de 500; su número de ejecuciones completadas es desconocido. Las comparaciones de 500 por configuración antes y después de M4 también pasaron, sin identificar la causa del crash. El reintento exitoso no demuestra estabilidad general. Los errores reciclan workers con frecuencia, por lo que esta mezcla tampoco valida 1 000 usos consecutivos exitosos por worker.

La revisión del PR añadió [trazas de ciclo de vida acotadas](bench/POOL-LIFECYCLE.json), reproducibles con `node bench/pool-lifecycle.ts`: reciclaje normal, error recuperable, timeout sintético, fallo de arranque y cierre de un slot reservado. No es otra corrida del soak ni una corrección demostrada del fallo nativo. El pool continúa opt-in. Un fallo de warmup sólo se reintenta por demanda encolada; no crea una cadena de reemplazos ociosos. `close()` espera también los workers reciclados cuya terminación sigue pendiente, y todos sus callers esperan la misma limpieza.

### Piloto de Pool con MCP

`npm run example:mcp -- orders pool` ejecuta un cliente y un servidor local por stdio con datos sintéticos. Para probar el segundo conjunto usa `npm run example:mcp -- tickets pool`. El servidor corre en otro proceso. Si termina inesperadamente, revisa el resultado de cualquier escritura antes de reintentar. Para volver al modo de un worker por ejecución usa `worker` en lugar de `pool` o quita el último argumento.

- El piloto reserva dos workers, admite hasta ocho trabajos en espera y recicla cada worker tras 100 usos o el primer error. El exceso recibe `Executor pool queue is full` antes de llamar herramientas.
- En la API configura `isolation: "pool"` y pasa los límites en `executor` del runner o `executorOptions` de MCP. Sin `maxQueue` la cola sigue sin límite por compatibilidad. Con `maxQueue: 0` sólo se admiten trabajos con capacidad inmediata.
- Cada worker tiene hasta `startupTimeoutMs` (5 000 ms por defecto) para quedar listo. Al enviar el trabajo empieza el watchdog de `timeoutMs + killGraceMs`. El plazo de QuickJS comienza después de instalar el puente interno y cubre todos los preludios del consumidor, el código y las esperas de herramientas. En los modos con worker el watchdog externo cubre también la construcción del contexto y del puente. La espera en cola queda fuera de ambos plazos. Un arranque fallido termina ese intento sin repetir la solicitud.
- Detén el piloto si hay fallos del proceso, respuestas inesperadas o alertas de tendencia. Conserva los registros y cierra el runner o servidor. La opción predeterminada de la biblioteca sigue siendo `worker`.

### Verificación del informe del pool

Ejecuta `npm run check:dist` antes de medir. El benchmark usa el paquete compilado. `node bench/pool-reuse.ts` verifica por separado 100 y 1 000 usos consecutivos, ausencia de estado global compartido y reemplazo al llegar al límite. El flujo **Pool verification** guarda el informe y el avance de cada ventana, incluso si la prueba termina con error.

El benchmark informativo conserva su código de salida. Para comprobar una corrida nueva, guarda su salida y exige que ambos comandos terminen correctamente.

```bash
report=$(mktemp)
node bench/soak.ts --runs 50 > "$report" && npm run check:soak -- "$report" 50
```

Sin el último argumento, el verificador exige 5 000 ejecuciones por configuración. Rechaza informes parciales, fallos de cierre, recuentos inconsistentes, resultados inesperados y alertas de tendencia. La prueba corta de 50 por configuración no mide tendencias. El benchmark distingue un plazo agotado en el ejecutor de un error de arranque o una terminación forzada. Un informe válido solo acredita esa corrida.

### Resultados parciales y helpers

`guardedBulkUpdate` distingue `applied`, `stopped` y `pending`. `stopped` identifica el objetivo que falló y conserva `outcome: "unknown"` ante timeout; `pending` contiene sólo los objetivos que nunca se intentaron. No reintentes el objetivo detenido sin reconciliar su efecto. `helpers.retry` y el snippet Python nunca reintentan una denegación de policy, incluso con un predicado personalizado. `helpers.batch` exige un tamaño entero positivo y `countBy` conserva claves como `constructor` y `__proto__`.

## Actualización del README

En `main`, **Update README** genera el resumen y la insignia. Con `README_SYNC_TOKEN` puede abrir el PR de sincronización. Si falta la credencial y hay cambios, guarda el parche en el artefacto `readme-sync` durante 14 días, avisa y deja la rama intacta. Para revisarlo sobre la revisión de origen usa `git apply --check readme-sync.patch`.

## Estructura

<!-- AUTO:MODULES:START -->
| Area | Files | Contents |
| --- | --- | --- |
| `src/` | 20 | `src/discovery-core.ts`, `src/discovery.ts`, `src/executor/default.ts`, `src/executor/pool-executor.ts`, `src/executor/quickjs-executor.ts`, `src/executor/worker-bridge.ts`, +14 more |
| `examples/` | 4 | `examples/mcp-client/run.ts`, `examples/mcp-server/server.ts`, `examples/plugin-consumer/plugin.ts`, `examples/plugin-consumer/run.ts` |
| `snippets/` | 1 | `snippets/ptc_helpers.py` |
| `scripts/` | 15 | `scripts/build.mjs`, `scripts/check-dist.mjs`, `scripts/check-dist.test.mjs`, `scripts/check-docs.mjs`, `scripts/check-secrets.sh`, `scripts/check-soak.mjs`, +9 more |
<!-- AUTO:MODULES:END -->

```
src/executor/                      nivel 3: WorkerExecutor (default), PooledWorkerExecutor (pool), QuickJSExecutor (inline)
src/policy.ts                      allowlist, aprobación, validación, presupuesto, auditoría
src/runner.ts                      entrada para plugins
src/mcp.ts                         adaptador MCP: registro directo de code
src/discovery.ts                   search_tools + execute, ranking léxico
src/sandbox/helpers.js             helpers del sandbox (JS puro)
src/recipes.ts                     workflows parametrizados
src/vendor/                        código MIT copiado de cloudflare/agents
snippets/ptc_helpers.py            helpers para Claude Programmatic Tool Calling
catalog/patterns.json              índice de patrones por tarea
examples/  tests/  bench/
```

Cómo ampliar: agrega un helper en `src/sandbox/helpers.js` (sin imports ni timers) o una recipe en `src/recipes.ts` (valida identificadores e incrusta parámetros con `JSON.stringify`). Después agrega una prueba y una entrada en `catalog/patterns.json`.

Documentos: [RESEARCH.md](RESEARCH.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [Revisión del PR #2](docs/PR2-READINESS.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). El código propio se distribuye bajo [MIT](LICENSE), copyright © 2026 Felipe González, según la decisión del dueño registrada en [SECURITY.md](SECURITY.md).

## Historial reciente

<!-- AUTO:RECENT_MERGES:START -->
| Commit | Date | Summary |
| --- | --- | --- |
| `f7894ab` | 2026-12-13 | Merge pull request #19 from fegome90-cmd/tester |
| `b4a8524` | 2026-12-13 | Merge pull request #18 from fegome90-cmd/developer |
| `2170a93` | 2026-12-13 | Merge pull request #17 from fegome90-cmd/fix/reconcile-ci-worker-stability |
| `eabe34c` | 2026-12-13 | fix(ci): reconcile main with the npm library and verify worker outcomes |
| `ecb5030` | 2026-11-28 | Merge pull request #10 from fegome90-cmd/developer |
<!-- AUTO:RECENT_MERGES:END -->
