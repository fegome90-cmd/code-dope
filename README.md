# Code Dope

Code Dope permite que un agente ejecute una función JavaScript en QuickJS-WASM, llame a las herramientas que habilita el host y devuelva un resultado filtrado. Por ejemplo, puede recorrer varias páginas de pedidos y entregar solo los identificadores pendientes. El host conserva las credenciales y decide qué llamadas autoriza.

**Versión 0.1.0** · [Integrada en `main`](https://github.com/fegome90-cmd/code-dope/pull/19) · Biblioteca ESM experimental para Node.js · Distribución desde Git (`private: true`).

![Code Dope. En una prueba sintética, el filtrado redujo de 4 402 a 854 los caracteres de salida enviados al modelo.](assets/readme/hero.svg)

## Qué usar

| Si necesitas… | Empieza por… | Ejemplo o referencia |
| --- | --- | --- |
| Combinar funciones de un plugin de Node | `createCodeRunner` de `code-dope` | [Plugin de notas](examples/plugin-consumer/plugin.ts) |
| Ofrecer una herramienta MCP `code` | `createCodeModeMcpServer` de `code-dope/mcp` | [Servidor por stdio](examples/mcp-server/server.ts) |
| Buscar herramientas antes de escribir el programa | `createSearchExecuteMcpServer` de `code-dope/mcp` | [Cliente y servidor en memoria](docs/integracion.md) |
| Filtrar, paginar o agrupar en un host con ejecución nativa | [Helpers JS](src/sandbox/helpers.js) o [snippet Python](snippets/ptc_helpers.py) | [Catálogo por tarea](catalog/patterns.json) |

Si una sola operación autorizada ya entrega el resultado, úsala directamente. Para comparar rutas, consulta la [prueba de concepto OFF, ON y AUTO](research/capability-selection/README.md). El selector se ejecuta desde el repositorio y queda fuera de las exportaciones del paquete.

## Primera ejecución

Usa Node.js 22.18 o superior. Para reproducir la configuración de CI usa Node 24, npm 11.19.1 y Python 3 para las pruebas de los snippets.

```bash
git clone https://github.com/fegome90-cmd/code-dope.git
cd code-dope
npm ci
npm run example:plugin
npm run example:mcp
npm run example:mcp -- tickets
```

Los ejemplos usan datos sintéticos. El plugin selecciona 10 notas y después archiva 5 de 6 notas fijadas. La política deniega el cambio de `n-1`. El cliente MCP arranca un servidor local por stdio y llama a `code`. El primer ejemplo devuelve 15 pedidos pendientes y el segundo, 17 tickets abiertos. Para verificar también la compilación, los tipos y el consumo del paquete instalado, ejecuta `npm run test:all`.

### Instalar un servidor local para agentes

Desde la raíz del clon, con Node 24 y npm 11, crea una carpeta nueva junto al repositorio. El instalador usa [Better-T-Stack](https://better-t-stack.dev/docs/cli), empaqueta la copia local y comprueba una llamada MCP por stdio. No requiere instalar las dependencias de desarrollo del clon.

```bash
npm run agent:init -- ../code-dope-agent
cd ../code-dope-agent
npm run --silent config -- codex
```

El servidor ofrece acceso de lectura al catálogo de patrones. La configuración se imprime para revisión. [Diagnóstico, conexión con Codex, Claude Code u OpenCode v2 y retirada](docs/agente-local.md).

### Instalar en otro proyecto

Este comando fija el commit de la [promoción a `main`](https://github.com/fegome90-cmd/code-dope/commit/13650b7f52b1653b277ffe93049de54c06239bdd). El repositorio incluye JavaScript y declaraciones TypeScript en `dist/`. La instalación del paquete no requiere compilar las fuentes.

```bash
npm install 'git+https://github.com/fegome90-cmd/code-dope.git#13650b7f52b1653b277ffe93049de54c06239bdd'
```

Si importas `code-dope/mcp`, instala también sus dependencias opcionales.

```bash
npm install '@modelcontextprotocol/sdk@^1.25.0' 'zod@^4'
```

### Ejecutar dos lecturas con un solo programa

Guarda el ejemplo como `pedidos.mjs` y ejecuta `node pedidos.mjs` desde el proyecto consumidor o desde la raíz del clon después de `npm ci`.

```js
import { createCodeRunner } from "code-dope";

const runner = createCodeRunner({
  tools: {
    orders: {
      list: () => [{ id: 1, pending: true }, { id: 2, pending: false }],
      currency: () => "CLP",
    },
  },
  policy: { read: ["orders.list", "orders.currency"], maxCalls: 2 },
});

try {
  const run = await runner.run(`async () => {
    const rows = await orders.list({});
    const currency = await orders.currency({});
    return { ids: rows.filter(row => row.pending).map(row => row.id), currency };
  }`);
  if (run.error) throw new Error(run.error);
  console.log(JSON.stringify(run.result), run.audit.length);
} finally {
  await runner.close();
}
```

La salida esperada es `{"ids":[1],"currency":"CLP"} 2`. El programa devuelve un resumen y el host registra dos llamadas. Para comprobar una denegación, retira `"orders.currency"` de `read` y conserva la herramienta en `tools`. La segunda llamada debe fallar antes de entrar a la función.

## Ejecución y límites

| `isolation` | Qué ocurre en cada ejecución | Cuándo elegirlo |
| --- | --- | --- |
| `"worker"` (predeterminado) | Un hilo nuevo ejecuta QuickJS y se descarta al terminar. | Punto de partida para agentes y servidores MCP. |
| `"pool"` | Reutiliza hilos y el módulo WASM. Crea un entorno QuickJS nuevo por ejecución. | Para medir cargas repetidas con cierre explícito. Sigue en evaluación por un [fallo nativo pendiente](bench/SOAK.json). |
| `"inline"` | QuickJS comparte el hilo del host. | Pruebas controladas donde se pueda tolerar el bloqueo del bucle de eventos. |

La política del host deniega herramientas sin clasificar y exige `approve` para cada escritura. Un timeout puede dejar una escritura con resultado desconocido. Antes de reintentar, comprueba el efecto en el sistema de origen. Los hilos comparten proceso con el host. Para código hostil usa además un proceso o contenedor de bajo privilegio.

La [guía de integración](docs/integracion.md) explica cómo configurar MCP y el pool, interpretar la auditoría y manejar resultados parciales. Consulta también [Seguridad](SECURITY.md) y [Arquitectura](ARCHITECTURE.md).

![El programa accede a las herramientas del host a través de un puente JSON y una política de autorización.](assets/readme/architecture.svg)

## Rendimiento observado

El [benchmark de Fase 3](bench/RESULTS.json) usó datos sintéticos y MCP en memoria. Las dos rutas hicieron cinco llamadas. El filtrado redujo los caracteres de salida que llegaron al modelo y el worker añadió tiempo de ejecución local. Los turnos y el contexto se estimaron con un guion fijo. Para repetir la medición usa `npm run bench`.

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

El margen de 150 ms del caso tras error queda fuera del intervalo medido. El caso frío crea un pool nuevo por muestra e incluye el arranque en `execute`. Las cifras corresponden a la máquina y la carga originales. El benchmark dejó sin medir los tokens reales, la latencia del modelo y la calidad del código generado.

Con las mismas 83 herramientas sintéticas habilitadas en ambos adaptadores, el test de discovery midió 39 757 → 1 710 caracteres de `listTools`: **23,25×**, con umbral de regresión de 20×. No es una medición de tokens.

La [comparación DIRECT y WORKER](research/capability-selection/evidence/POC.md) incluye una prueba separada con un modelo real y un programa fijo. En una única observación, el worker consumió 503 tokens y el agregador directo 490. La muestra es insuficiente para elegir una ruta automática o estimar un ahorro general.

### Carga sostenida (`node bench/soak.ts`)

Este bench es informativo y queda fuera de `test:all`. El segundo intento completó 5 000 ejecuciones por configuración, pool de tamaño 2, con 90 % OK, 5 % throw y 5 % timeout. Cada configuración terminó con 0 resultados inesperados y 502 workers creados. Las métricas completas y el primer intento fallido quedan en [bench/SOAK.json](bench/SOAK.json).

| `maxUses` | RSS final / primer tramo | p95 final / primer tramo | Alertas de tendencia |
|---|---:|---:|---|
| 100 | 1,162× | 0,847× | Ninguna |
| 1 000 | 1,023× | 1,126× | Ninguna |

Los umbrales son RSS > 1,5× o p95 > 2×. El primer intento terminó con exit 139 antes de emitir una ventana de 500; su número de ejecuciones completadas es desconocido. Las comparaciones de 500 por configuración antes y después de M4 también pasaron, sin identificar la causa del crash. El reintento exitoso no demuestra estabilidad general. Los errores reciclan workers con frecuencia, por lo que esta mezcla tampoco valida 1 000 usos consecutivos exitosos por worker.

Las [trazas de ciclo de vida](bench/POOL-LIFECYCLE.json) cubren el reciclaje normal, un error recuperable, un timeout sintético, un fallo de arranque y el cierre de un puesto reservado. Para repetir estos cinco escenarios ejecuta `node bench/pool-lifecycle.ts`. Las trazas describen el comportamiento del pool y dejan abierta la causa del fallo nativo.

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
report_dir=$(mktemp -d)
report="$report_dir/soak.json"
node bench/soak.ts --runs 50 > "$report" && npm run check:soak -- "$report" 50
```

Sin el último argumento, el verificador exige 5 000 ejecuciones por configuración. Rechaza informes parciales, fallos de cierre, recuentos inconsistentes, resultados inesperados y alertas de tendencia. La prueba corta de 50 por configuración no mide tendencias. El benchmark distingue un plazo agotado en el ejecutor de un error de arranque o una terminación forzada. Un informe válido solo acredita esa corrida.

## Documentación y desarrollo

- [Guía de integración](docs/integracion.md) · [Arquitectura](ARCHITECTURE.md) · [Glosario](GLOSSARY.md)
- [Estado y pendientes](docs/roadmap.md) · [Investigación inicial](RESEARCH.md) · [Revisión histórica del PR #2](docs/PR2-READINESS.md)
- [Contribuir](CONTRIBUTING.md) · [Seguridad](SECURITY.md) · [Licencia MIT](LICENSE) · [Avisos de terceros](THIRD_PARTY_NOTICES.md)

Si modificas `src/`, ejecuta `npm run build` e incluye `dist/` en el mismo commit. Agrega el resultado al índice antes de `npm run test:all`. El control de deriva compara la compilación con el índice de Git. Para agregar una receta o un helper, incluye su prueba y actualiza el [catálogo](catalog/patterns.json).

## Actualización del README

En `main`, **Update README** genera el resumen y la insignia. Con `README_SYNC_TOKEN` puede abrir el PR de sincronización. Si falta la credencial y hay cambios, guarda el parche en el artefacto `readme-sync` durante 14 días, avisa y deja la rama intacta. Para revisarlo sobre la revisión de origen usa `git apply --check readme-sync.patch`.

## Inventario de main

![Estado del paquete en la última sincronización de main](assets/readme/status-badge.svg)

<!-- AUTO:STATUS:START -->
| Field | Value |
| --- | --- |
| Package version | `v0.1.0` |
| Node.js Target | `>=22.18 (.node-version: 24)` |
| Files | 20 src · 5 examples/snippets · 19 test files · 15 scripts |
| Last non-sync commit | `f7894ab` (2026-12-13) |
| Core Library | Included in this tree |
<!-- AUTO:STATUS:END -->

<!-- AUTO:MODULES:START -->
| Area | Files | Contents |
| --- | --- | --- |
| `src/` | 20 | `src/discovery-core.ts`, `src/discovery.ts`, `src/executor/default.ts`, `src/executor/pool-executor.ts`, `src/executor/quickjs-executor.ts`, `src/executor/worker-bridge.ts`, +14 more |
| `examples/` | 4 | `examples/mcp-client/run.ts`, `examples/mcp-server/server.ts`, `examples/plugin-consumer/plugin.ts`, `examples/plugin-consumer/run.ts` |
| `snippets/` | 1 | `snippets/ptc_helpers.py` |
| `scripts/` | 15 | `scripts/build.mjs`, `scripts/check-dist.mjs`, `scripts/check-dist.test.mjs`, `scripts/check-docs.mjs`, `scripts/check-secrets.sh`, `scripts/check-soak.mjs`, +9 more |
<!-- AUTO:MODULES:END -->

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
