# Integrar Code Dope en un agente

Empieza con el [ejemplo de dos lecturas](../README.md#ejecutar-dos-lecturas-con-un-solo-programa). Si tu plugin ya tiene funciones locales, usa `createCodeRunner`. Si tienes un `McpServer`, elige una de las dos interfaces de `code-dope/mcp`. Ambas aplican la misma política a las llamadas del programa.

## Probar MCP en memoria

| Adaptador | Qué ve el agente | Entrada |
| --- | --- | --- |
| `createCodeModeMcpServer` | `code`, con los tipos del catálogo visible | `{ code }` |
| `createSearchExecuteMcpServer` | `search_tools` devuelve coincidencias y sus tipos. `execute` ejecuta el programa. | `{ query, limit }` y luego `{ code }`. El límite opcional va de 1 a 20 y vale 5 por defecto. |

Guarda este ejemplo como `catalogo.mjs` en el clon con `npm ci` o en un proyecto con las [dependencias MCP instaladas](../README.md#instalar-en-otro-proyecto). Ejecuta `node catalogo.mjs`. Usa dos conexiones locales en memoria, una entre el cliente y el adaptador y otra entre el adaptador y el servidor de origen.

```js
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createSearchExecuteMcpServer } from "code-dope/mcp";

const upstream = new McpServer({ name: "catalog", version: "1.0.0" });
upstream.registerTool("stock", { description: "Stock disponible", inputSchema: {} },
  async () => ({ content: [{ type: "text", text: '{"units":7}' }] }));

const server = await createSearchExecuteMcpServer({
  upstream,
  policy: { read: ["codemode.stock"], maxCalls: 1 },
});
const client = new Client({ name: "demo", version: "1.0.0" });
const [a, b] = InMemoryTransport.createLinkedPair();
try {
  await server.connect(a);
  await client.connect(b);
  const hits = await client.callTool({
    name: "search_tools", arguments: { query: "stock" },
  });
  assert.match(hits.content[0].text, /stock/);
  const reply = await client.callTool({
    name: "execute", arguments: { code: "async () => (await codemode.stock({})).units" },
  });
  assert.ok(!reply.isError);
  assert.equal(reply.content[0].text, "7");
  console.log(reply.content[0].text);
} finally {
  try { await client.close(); } finally { await server.close(); }
}
```

Debe imprimir `7`. La búsqueda limita los tipos que se muestran al agente. Cada invocación pasa por la política del host, incluso si el agente conoce el nombre de la herramienta sin buscarla.

- Entrega un `upstream` sin conectar. Los adaptadores leen todas las páginas al iniciar. Si un cursor se repite, la inicialización falla. Un servidor previamente conectado conserva su conexión y se rechaza como entrada.
- `code` y `execute` devuelven texto con JSON o `undefined`. Revisa `isError` y el truncamiento antes de interpretar el contenido. Ambos usan 24 000 caracteres por defecto, incluido el marcador `…[truncated]`. Solo `execute` permite ajustar `maxResponseChars`. Filtra o pagina antes de devolver datos grandes.
- `await server.close()` espera la limpieza. El adaptador cierra la conexión que abrió y el pool que creó. Si pasaste una instancia en `executor`, debes cerrarla tú cuando corresponda. La desconexión del cliente también inicia la limpieza del adaptador.

Para ver el transporte por stdio, revisa el [cliente](../examples/mcp-client/run.ts) y el [servidor](../examples/mcp-server/server.ts). La variable de aprobación del ejemplo simula una decisión sobre datos ficticios. En un consumidor real, decide cada escritura según sus argumentos y su contexto.

## Definir permisos y límites

El host registra las funciones y configura [`ToolPolicy`](../src/policy.ts). Mantén las credenciales en esas funciones y filtra sus respuestas. Trata el contenido recibido como datos sin autoridad para dar instrucciones.

1. Usa nombres calificados como `orders.list`. Una regla sin proveedor puede coincidir en más de un proveedor. Para una herramienta MCP llamada `catalog.lookup`, escribe `codemode.catalog.lookup` en la política.
2. Clasifica cada herramienta como `read` o `write`. `deny` tiene prioridad y `write` prevalece sobre `read`. Si `delete-user` y `delete_user` coexisten, usa nombres exactos en las listas de permisos y en `validate`. En ese caso `*` no habilita las variantes y `deny` cubre ambas.
3. Configura `validate` para revisar argumentos antes de aprobar. Una función validadora acepta con `true` o `undefined` y rechaza con un mensaje. Un objeto con `safeParse` debe devolver `success: true` para aceptar. Los cambios hechos por los validadores y aprobadores en sus copias no modifican los argumentos de ejecución.
4. Para cada escritura exige que `approve` devuelva `true`. Respeta su `signal` de cancelación. `withPolicy` cierra los permisos al terminar la ejecución e impide que una aprobación tardía inicie una llamada. `guardFns` por sí solo carece de ese ciclo de vida.

| Opción | Valor inicial | Qué controla |
| --- | ---: | --- |
| `policy.maxCalls` | 50 | Presupuesto por ejecución. Cada programa tiene su propio presupuesto. |
| `policy.callTimeoutMs` | 15 000 ms | Espera por llamada a la función host. El vencimiento puede dejar efectos pendientes. |
| `policy.maxResultChars` | 1 000 000 | Tamaño del resultado serializado que una herramienta devuelve al programa. |
| `timeoutMs` del ejecutor | 30 000 ms | Plazo del programa, incluida la espera de herramientas. |
| `memoryLimitBytes` del ejecutor | 32 MiB | Memoria de QuickJS. El proceso Node y el hilo tienen otros consumos. |

## Evaluar el pool

En el ejemplo del README, define esta constante antes de crear el runner y agrega `...opcionesPool` junto a `tools` y `policy`. Mantén `await runner.close()` en `finally`. Los valores corresponden a los [predeterminados del pool](../src/executor/pool-executor.ts).

```js
const opcionesPool = {
  isolation: "pool",
  executor: { size: 2, maxUses: 100, idleMs: 30_000, prewarm: true },
};
```

En los adaptadores MCP pasa `isolation: "pool"` y los parámetros en `executorOptions`. En MCP la clave `executor` recibe una instancia ya construida.

Los trabajos adicionales esperan en orden de llegada. La cola no tiene límite por defecto. El [piloto por stdio](../README.md#piloto-de-pool-con-mcp) configura `maxQueue: 8`. Si se llena, el ejecutor devuelve `Executor pool queue is full` antes de llamar herramientas. El arranque dispone de `startupTimeoutMs` (5 000 ms por defecto) y la espera en cola queda fuera del plazo de ejecución. Cada error de ejecución descarta el worker. También se recicla tras `maxUses` ejecuciones exitosas. Con `prewarm: true` se inicia un reemplazo al reciclar, salvo por inactividad o cierre. Un fallo de arranque solo se reintenta si hay demanda en cola. Si gestionas el ejecutor directamente, `stats.warming` cuenta los puestos en preparación y `stats.alive` incluye los puestos activos en el pool, sin contar los hilos retirados que aún terminan.

`runner.close()` es idempotente. Con pool termina el trabajo activo y en cola y espera la limpieza. Con `worker` o `inline` deja terminar las ejecuciones en curso. En todos los modos una llamada posterior a `run()` devuelve el error `CodeRunner is closed`.

Antes de adoptar el pool, consulta la [evidencia de carga](../bench/SOAK.json) y la [verificación del informe](../README.md#verificación-del-informe-del-pool). La causa del fallo nativo con código de salida 139 sigue abierta.

## Interpretar el resultado

`runner.run()` devuelve `result`, `error` cuando corresponde, `logs`, `audit` y `durationMs`. Distingue el error del programa, el estado de la receta y el resultado de cada llamada.

| Señal | Acción del consumidor |
| --- | --- |
| `decision: "denied"` | Revisa clasificación, argumentos, presupuesto y aprobación. Evita reintentos automáticos. |
| `decision: "allowed"` | Comprueba además `ok` y `outcome` para conocer el resultado. |
| `outcome: "unknown"` | Consulta el estado de la operación en origen antes de repetir una escritura. |
| `afterExecutionEnd: true` | La llamada ya había empezado y terminó después del programa. Conserva el registro tardío. |
| `paginatedFilter` con `truncated: true` | Presenta la muestra como parcial. |
| `fanOutEnrich` con `ok: false` | Conserva los datos obtenidos y consulta `errors` por identificador. |
| `guardedBulkUpdate` | Empieza en simulación por defecto. Ante un fallo, `data.applied` enumera lo aplicado, `data.stopped` identifica la operación detenida y `data.pending` contiene solo lo aún no intentado. |

El receptor `policy.audit` debe manejar sus propios errores de entrega. La biblioteca conserva el resultado de la llamada si el receptor falla y no garantiza persistencia. Una terminación forzada del worker puede perder los logs del programa.

Consulta las [recetas](../src/recipes.ts), sus [pruebas](../tests/helpers-recipes.test.ts) y el [catálogo para agentes](../catalog/patterns.json).
