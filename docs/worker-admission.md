# Límite de hilos por instancia

Para limitar la cantidad de hilos vivos, comparta una instancia entre las solicitudes que consumen el mismo presupuesto:

```ts
import { createDefaultExecutor } from "code-dope";

const executor = createDefaultExecutor("worker", { maxLiveWorkers: 4 });
```

En `createCodeRunner`, use `executor: { maxLiveWorkers: 4 }`. En `createCodeModeMcpServer` y `createSearchExecuteMcpServer`, use `executorOptions: { maxLiveWorkers: 4 }` si el adaptador crea el ejecutor. En los tres casos, omita `isolation` o indique `"worker"`. Si el modo es dinámico, compruebe que sea `"worker"` antes de pasar el límite.

Si declara el tipo de las opciones por separado, use `CodeRunnerOptions<"worker">`,
`CodeModeMcpOptions<"worker">` o `SearchExecuteOptions<"worker">` para incluir el límite.
Sin el parámetro de tipo, las interfaces admiten cualquier modo y solo las opciones comunes.

La fábrica lee `maxLiveWorkers` una sola vez al crear el ejecutor, incluso si
la opción proviene de un getter heredado o de una propiedad no enumerable.
En `pool` e `inline` rechaza el límite también en esos casos.

También se puede usar `new WorkerExecutor({ maxLiveWorkers: 4 })`. El límite debe ser un entero positivo seguro; los valores inválidos producen un `RangeError`. Sin esta opción no hay límite de admisión por instancia. Crear un ejecutor por solicitud no limita el proceso completo.

Al agotarse los cupos, `execute` devuelve `{ result: undefined, error: "Worker capacity exhausted", logs: [] }` sin poner el programa en cola ni llamar herramientas. Si falla la construcción del hilo, se devuelve el cupo y la promesa se rechaza con el error original.

El resultado del programa puede llegar antes de que termine el hilo. Solo el evento `exit` libera su cupo. Si `terminate()` rechaza, Node emite una advertencia con código `CODE_DOPE_WORKER_TERMINATION_FAILED` en el host, sin incluir el contenido del error. Si nunca llega `exit`, el cupo permanece ocupado. La advertencia no modifica el resultado ni justifica repetir una escritura.

El modo predeterminado sigue siendo `worker`. La fábrica rechaza el límite en `inline` y `pool`, al igual que el constructor de `PooledWorkerExecutor`. El pool opcional conserva sus controles `size` y `maxQueue`; esta medida no resuelve la salida 139.

## Prueba diferencial

Se adaptó el [patrón de reserva de Pi](https://github.com/earendil-works/pi/blob/9a1e8eb239a6a4f9ea192ecc39290726004786cb/packages/codemode/src/runtime/host.ts#L29-L38) sin incorporar una dependencia. La [prueba local](../tests/worker-admission.test.ts) usa hilos reales y lecturas sintéticas. Con cuota uno y la terminación retenida, la base admitió dos lecturas antes de la primera salida. La candidata admite una y recupera la capacidad tras la salida real. La prueba también simula el rechazo de la terminación y un error de clonación al construir el hilo.
