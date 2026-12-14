# X3 · Cancelación cooperativa en el host

Laboratorio opcional para Node 24. No se exporta desde el paquete. Solo usa
herramientas sintéticas del espacio `tools` y contadores en memoria.

```sh
timeout 60 node --test research/pi-cancellation/*.test.ts
timeout 45 node node_modules/typescript/bin/tsc --noEmit --strict --target es2022 --module nodenext --allowImportingTsExtensions --skipLibCheck research/pi-cancellation/*.ts
```

[runScoped](scoped.ts) adapta el [cierre de llamadas pendientes de Pi](https://github.com/earendil-works/pi/blob/9a1e8eb239a6a4f9ea192ecc39290726004786cb/packages/codemode/src/runtime/execution.ts#L386-L455).
Cada ejecución crea un runner Worker. Solo las funciones del host reciben
`fn(args, { signal })`. La señal combina cancelación externa, fin de ejecución y
cancelación individual. La aprobación conserva la señal del runner y comprueba
la cancelación antes y después de esperar. El despacho vuelve a comprobarla.

**Un solo reloj.** La política conserva la validación, el presupuesto y el plazo
por llamada. Cuando emite `unknown`, el adaptador cancela esa llamada antes de
reenviar el registro al observador. No añade un temporizador. La prueba de
concurrencia mantiene activa una segunda herramienta hasta recibir el aborto
de la primera; así distingue el plazo individual del cierre del runner.

**Límite de correlación.** El despacho no recibe el `seq` de auditoría. Por eso
se rechaza una segunda invocación simultánea del mismo nombre dentro de la
misma ejecución, antes de entrar en la función sintética. Es un fallo del
adaptador, no una denegación de la política. No se generaliza a un catálogo real.

## Prueba diferencial

[Las pruebas](scoped.test.ts) liberan cada operación independiente después del
veredicto, sin estimar el tiempo de arranque del Worker. No se repite una escritura.

| Escenario tras el plazo | Señal cancelada al liberar | Efectos | Auditoría |
| --- | --- | ---: | --- |
| Runner base | Sin señal | 1 | unknown |
| Herramienta cooperativa | Sí | 0 | unknown |
| Herramienta que ignora la señal | Sí | 1 | unknown |

En los tres casos [U0](../../examples/write-reconciliation/reconcile.ts) indica
`reconcile`, nunca un reintento. También se comprueban la cancelación previa,
la aprobación pendiente, el aborto durante una llamada activa, el presupuesto
y el registro tardío de una operación sin `await`.

Cancelar no revierte efectos ni interrumpe por la fuerza una promesa, una
aprobación o el código guest. Una herramienta debe comprobar la señal antes
del efecto. No se verifican colas, Pool, transporte MCP ni servicios externos.
