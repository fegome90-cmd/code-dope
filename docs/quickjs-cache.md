# Recuperación de la caché de QuickJS

Las instancias de `QuickJSExecutor` del mismo entorno JavaScript comparten la
carga de QuickJS-WASM. Si falla, las llamadas que esperaban esa carga reciben
el mismo error. La caché descarta la promesa rechazada solo si sigue siendo
la actual. La siguiente llamada explícita inicia una nueva carga; el ejecutor
no repite ningún programa. El descarte tras un fallo de limpieza no cambia.

Se adapta el [patrón de invalidación de Pi](https://github.com/earendil-works/pi/blob/9a1e8eb239a6a4f9ea192ecc39290726004786cb/packages/codemode/src/wasm.ts#L17-L35)
sin incorporar su cargador ni reemplazar el módulo de Emscripten.

## Prueba diferencial local

Ejecutar `node --test tests/quickjs-cache.test.ts` sobre las fuentes. La prueba
inyecta un único rechazo en el proceso de prueba y usa WASM real en la carga
siguiente. La primera pareja de llamadas comparte un error sin ejecutar ninguna
lectura. En la base `774a6c5`, la segunda pareja vuelve a fallar. Con el cambio,
devuelve `[42, 42]`: dos inicializaciones en total y dos lecturas sintéticas.
