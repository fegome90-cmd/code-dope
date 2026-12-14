# Hoja de ruta

## Estado de la versión 0.1.0

La biblioteca llegó a `main` el 13 de diciembre de 2026 mediante el [PR #19](https://github.com/fegome90-cmd/code-dope/pull/19), después de la [integración en developer](https://github.com/fegome90-cmd/code-dope/pull/17) y la [promoción a tester](https://github.com/fegome90-cmd/code-dope/pull/18). El [commit de referencia](https://github.com/fegome90-cmd/code-dope/commit/f7894abd69a413e3166d1d44d293af2cc4916fdb) contiene el código y `dist/`. El paquete sigue como `private: true` y su API es experimental.

| Área | Qué está disponible | Alcance y evidencia |
| --- | --- | --- |
| Núcleo | `createCodeRunner`, política, recetas, helpers y tres modos de ejecución | [Punto de entrada](../src/index.ts) y [consumidor del paquete](../tests/package.test.ts). El modo predeterminado es `worker`. |
| MCP | Registro directo de `code` o búsqueda progresiva con `search_tools` y `execute` | [Guía de integración](integracion.md) y [pruebas de los adaptadores](../tests/pr2-mcp.test.ts). |
| Selección de capacidades | Prueba local OFF, ON y AUTO con host sintético | [Instrucciones del PoC](../research/capability-selection/README.md). El agente elige la ruta en AUTO y el host comprueba permisos. El selector queda fuera de las exportaciones. |
| Rendimiento | [Benchmark sintético](../bench/RESULTS.json) y [comparación DIRECT y WORKER](../research/capability-selection/evidence/POC.md) | El segundo estudio incluye una observación con un modelo y un programa fijo. Falta evidencia para automatizar la elección de ruta. |

## Pendientes de validación

- **Pool.** Investigar el fallo nativo con salida 139 del [primer intento de carga](../bench/SOAK.json). El reintento y las [trazas de ciclo de vida](../bench/POOL-LIFECYCLE.json) aportan evidencia acotada. El pool sigue siendo opcional.
- **Selección de rutas.** Antes de intercambiar DIRECT y WORKER, definir el presupuesto por tarea, las garantías de cancelación y la cobertura de auditoría. La comparación actual usa presupuestos por solicitud o por programa según la ruta.
- **Evaluación con modelos.** Los hitos M8 y M9 del [plan de Fase 3](../PLAN.md) siguen pendientes. La prueba acotada del PoC deja sin medir la generación autónoma de código y el rendimiento general con servicios reales.

El [handoff de Fase 3](../HANDOFF-2026-11-26-PHASE-3.md) y la [revisión del PR #2](PR2-READINESS.md) documentan etapas anteriores. Para cambios nuevos, sigue [CONTRIBUTING.md](../CONTRIBUTING.md). La [licencia MIT](../LICENSE) y el paso a `main` no autorizan publicar el paquete, desplegar servicios ni realizar pruebas con costo.

## Propuesta histórica del bootstrap

| Fase | Entrega | Criterio de salida |
| --- | --- | --- |
| 0. Fundación | Paquete ESM privado, tipado estricto, lockfile, prueba de empaquetado y CI | Un consumidor externo importa el tarball en JavaScript y resuelve las declaraciones en TypeScript. No hay dependencias de ejecución. |
| 1. Contrato y línea base | Estudiar catálogo, plan declarativo y recibos. Hardening Loop conserva su herramienta actual durante la prueba nativa. | Contrato provisional con casos positivos y negativos; las cuatro llamadas y los recibos de Work se verifican por separado si hay conexión. No confundir la prueba local con invocación nativa. |
| 2. Núcleo | Validación previa, límites y ejecución de operaciones aprobadas; resultados por paso, sin falso éxito parcial. | Pruebas reproducibles de entradas inválidas, límites y fallos parciales; no hay efectos al importar. |
| 3. Adaptadores | Un adaptador MCP opt-in y dos consumidores distintos antes de estabilizar la API. | Ejecutar los dos consumidores contra un tarball instalado y probar el camino real del adaptador. La publicación se decide aparte. |

Sólo comparar rendimiento si existe un flujo real que agrupar. Emparejar ejecución directa y por lote con los mismos resultados internos. Separar llamadas al host, operaciones del servidor, latencia y tokens; si Work no muestra tokens, quedan no medidos.

## Qué viene de cada fuente

- [Kit fundador TypeScript](https://github.com/fegome90-cmd/kit_fundador/blob/c212571d500d737ed4d7527e41f1ae9287a3e777/templates/fastify-core/package.json): Node 24, pnpm fijado, ESM y TypeScript estricto. No trae Fastify ni un servicio al núcleo.
- [Kit fundador Python](https://github.com/fegome90-cmd/kit-fundador-python/blob/9014c932eff05498c40757db07e1ca43b6f78357/scripts/verify_template.py#L191-L255): verificar el artefacto en un consumidor independiente. Se adapta el patrón, no el script ni los servicios del kit.
- [Constitución Agéntica](https://github.com/fegome90-cmd/constitucion-ai/blob/cdb626e0960e88e3be1ce4a1755f5441a1dbe251/constitution/AGENTIC-CONSTITUTION.md): validación proporcional, evidencia distinguible y autoridad humana. No se heredan excepciones ni se crean roles permanentes.
- [UTCP Code Mode](https://github.com/universal-tool-calling-protocol/code-mode): referencia de contratos y descubrimiento. No es una dependencia ni el ejecutor de Code Dope.
