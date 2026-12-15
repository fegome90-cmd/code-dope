# Tipos de salida en el catálogo

Por defecto, `typesFor` conserva las declaraciones anteriores: la salida es
`unknown`, incluso si el catálogo incluye `outputSchema`. El tercer argumento
`true` permite describir el valor final que recibe el programa **solo cuando
el host garantiza su forma**. Si una herramienta puede devolver formatos
distintos sin esa garantía, omita su esquema en el catálogo de entrada.

```ts
import { typesFor } from "code-dope";

const entries = [
  {
    name: "lookup",
    outputSchema: {
      type: "object",
      properties: { zone: { type: "string" } },
      required: ["zone"],
    },
  },
  { name: "mixed" },
];
const declarations = typesFor(entries, undefined, true);
```

El consumidor puede leer `zone` como cadena en el resultado de `lookup`.
Debe comprobar el resultado de `mixed` antes de acceder a sus propiedades.
Si hay nombres que colisionan, determine el conjunto de nombres ambiguos
antes de filtrar el catálogo. Por ejemplo, si solo se permite `get-id`,
proporcione las entradas autorizadas y `new Set(["get-id", "get_id"])` como segundo
argumento. Así se conserva `codemode["get-id"]` sin declarar la otra herramienta.

La generación reutiliza el conversor local de JSON Schema y sus límites de
profundidad, trabajo y tamaño. Una referencia recursiva se corta con
`unknown`. Se descartan contenedores mal formados como `properties: "bad"`,
pero no se valida el esquema completo ni el valor en tiempo de ejecución.

Si falla la lectura o la conversión de la salida, se conserva el tipo de
entrada y solo esa salida pasa a `unknown`. Si `$ref` es una propiedad
heredada o tiene un getter, la salida pasa a `unknown` sin invocarlo.
Las referencias locales declaradas como datos propios siguen funcionando.
También se usa `unknown` cuando
un objeto, incluso anidado, combina campos declarados con un esquema en
`additionalProperties`. En TypeScript, el índice de cadena también se
aplica a los campos declarados. Por precaución, no se intenta demostrar
que sus tipos sean compatibles. Los diccionarios sin campos declarados
conservan su tipo.

En las salidas con elementos por posición (`items` como lista en draft-07 o
`prefixItems` en 2020-12), el conversor produce una tupla de longitud fija.
Para conservar ese tipo, `minItems` debe coincidir con el número de posiciones
y el esquema debe impedir elementos extra: mediante `maxItems` igual a esa
longitud, `additionalItems: false` en draft-07 o `items: false` en 2020-12.
Si falta alguna garantía, la salida completa pasa a `unknown`, incluso para
tuplas anidadas o referenciadas. Un arreglo homogéneo como
`{ type: "array", items: { type: "string" } }` conserva `Array<string>`.

Los adaptadores MCP no activan esta opción. Aunque `structuredContent` cumpla
el esquema, `toolResult` tiene prioridad y puede tener otra forma. La
[prueba en sombra](../tests/discovery-output.test.ts) compara declaraciones
con datos sintéticos, compila consumidores con asignaciones válidas e
incompatibles y comprueba esa divergencia con un servidor MCP en memoria.
