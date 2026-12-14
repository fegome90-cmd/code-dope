# code-dope — instrucciones para agentes

- Empieza por [la hoja de ruta](docs/roadmap.md) y `catalog/patterns.json`. El último `HANDOFF-*.md` de la raíz describe la Fase 3 anterior a la integración. Lee también los documentos que indique para el área afectada.
- Node ≥ 22.18, TypeScript sin build en desarrollo (type stripping): imports relativos con extensión `.ts`, `import type` para tipos, sin `enum` ni `namespace`.
- Después de cambiar `src/`, corre `npm run build` y commitea `dist/` junto con las fuentes; `test:all` verifica su deriva con `check:dist`. No edites `dist/` a mano. TypeScript está fijado en 5.9.3; la distribución usa JavaScript compilado y no tiene `prepare`.
- Antes de cada commit: `npm run test:all` en verde (`check:dist`, pruebas JS, Python, typecheck, `test:infra` y `test:pkg`). Agrega el `dist/` reconstruido al índice antes del gate: `check:dist` compara el build con el índice y también rechaza archivos generados sin versionar. No debilites `tests/review-regressions.test.ts`, `tests/executor.test.ts` ni `tests/pool-contract.test.ts`: no borrar ni saltar pruebas ni relajar asserts. Si una expectativa protegida impide una mejora, detente y reporta.
- Seguridad (no negociable): nunca `node:vm`, `eval` ni `new Function` en el host para código del modelo. La policy es fail-closed. Las credenciales solo viven en funciones host.
- El adaptador registra `code` directamente con el SDK de MCP. `@cloudflare/codemode` aporta el contrato de ejecutor. `src/vendor/` es MIT copiado, no lo edites salvo para sincronizar con upstream.
- Nuevo helper → `src/sandbox/helpers.js` (sin imports ni timers). Nueva recipe → `src/recipes.ts` (valida identificadores, parámetros con `JSON.stringify`). Agrega su prueba y su entrada en el catálogo.
- No modificar otros repos, no publicar paquetes, no activar servicios facturables sin autorización.
- Los archivos temporales van solo en el scratchpad o en un directorio de `os.tmpdir()` creado con `mkdtemp`; nunca sueltos en el repo ni en `/tmp`. El soak es informativo, se ejecuta fuera de `test:all` y debe conservar también los intentos fallidos. El primer crash nativo de Fase 3 sigue sin causa identificada.
