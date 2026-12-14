# Conciliar una escritura sin repetirla

Una herramienta puede completar el efecto y luego fallar la entrega de su respuesta. Por ejemplo, `"saved"` ocupa siete caracteres en JSON, incluidas las comillas. Con un límite de tres, el host registra `failed` aunque la escritura ya ocurrió.

El consumidor asigna un identificador distinto a cada operación antes de ejecutarla. En este ejemplo hay una sola escritura por ejecución. El host conserva el identificador en el cierre de auditoría: `seq` puede volver a 1 en otra ejecución. El clasificador solo recibe una copia del registro, nunca la herramienta.

```ts
import { createCodeRunner, type AuditRecord } from "../../src/index.ts";
import { writeDisposition } from "./reconcile.ts";

const records = new Map<string, AuditRecord>();
const effects: string[] = [];
const operationId = "synthetic-01";
const runner = createCodeRunner({
  tools: { t: { save: () => {
    effects.push(operationId);
    return "saved";
  } } },
  policy: {
    write: ["t.save"],
    approve: () => true, // Solo para esta simulación en memoria.
    maxResultChars: 3,
    audit: record => records.set(operationId, structuredClone(record)),
  },
});
try {
  await runner.run("async () => t.save({})");
  console.log(effects.length, writeDisposition(records.get(operationId))); // 1 reconcile
} finally {
  await runner.close();
}
```

- `not-dispatched`: se denegó ese intento antes del despacho.
- `reported-success`: la herramienta informó éxito. No es un comprobante externo.
- `reconcile`: falta el registro, venció el plazo o no consta el éxito. Consultar la operación original mediante una lectura autorizada en el sistema responsable. Si no existe esa posibilidad, detenerse. Nunca reenviar la escritura.
- `outside-write-scope`: la llamada permitida no es una escritura.

Un registro tardío se evalúa para la operación original. La marca `afterExecutionEnd` indica cuándo terminó la llamada, no si se revirtió el efecto. El mapa es temporal; no garantiza correlación persistente ni idempotencia entre sistemas.

Desde la raíz: `node --test tests/write-reconciliation.test.ts`.
