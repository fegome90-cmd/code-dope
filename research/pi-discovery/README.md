# X5 · Búsqueda en sombra

Laboratorio opcional con datos sintéticos. Requiere Node 24 y una copia local
de Pi ya compilada y verificada (1.10.0, revisión
`9a1e8eb239a6a4f9ea192ecc39290726004786cb`). Desde la raíz de Code Dope:

```sh
PI_ROOT=/ruta/absoluta/a/pi timeout 60 node --test research/pi-discovery/*.test.*
```

La prueba comprueba la versión y resuelve la exportación ESM pública
`@earendil-works/pi-codemode/discovery` desde esa copia. No verifica el
commit de origen ni instala paquetes. Sin la ruta o el módulo, falla.

## X5-1 · Qué se comparte

En cada consulta, `shadow.mjs` valida nombres y prefijos y calcula colisiones
sobre el catálogo completo. Aplica `policyAllows` antes de copiar metadatos:
de ocho herramientas y dos espacios de nombres quedan seis y uno. Solo envía
nombre, descripción, esquema de entrada y referencia al espacio de nombres;
del espacio, solo nombre y descripción. Los esquemas y textos autorizados son
sintéticos y se consideran aptos para compartir. No se ejecutan herramientas.

## X5-2 · Qué se comprueba

`searchTools` determina la respuesta. La función pública `searchCatalog`
de Pi recibe una copia independiente. La prueba compara el orden local completo
con una llamada directa a `searchTools`. Para cada buscador, la tabla fija por
separado el primer resultado esperado o la ausencia de resultados:

| Consulta | Code Dope | Pi |
| --- | --- | --- |
| screenshot window | window | capture |
| postalCode | sin resultados | lookup |
| read_invoice | read_invoice | read_invoice |
| maritime | sin resultados | get_record |
| tránsito | traffic | traffic |
| missingzzz, secretxyz (por separado) | sin resultados | sin resultados |

Los controles rechazan vacíos inesperados, órdenes incorrectos, duplicados,
límites inválidos y nombres revocados. Una referencia obsoleta a un espacio
de nombres o una excepción de la candidata deja intacta la respuesta local.
La clasificación no autoriza llamadas. La prueba es síncrona: no aísla
bloqueos ni mide latencia. Estos ejemplos no demuestran superioridad general
ni justifican cambiar el buscador de producción.
