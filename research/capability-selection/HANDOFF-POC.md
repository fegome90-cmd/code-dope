# Handoff: capability selection PoC

## Resultado y alcance

La implementación del PoC partió de `9ea7c8e66e0b8ca7a566c7a43b1801c3e0298759`,
en `feat/capability-selection-research` hacia `developer`. La etapa original se
limitó a `research/capability-selection/`. El candidato de integración incluyó
por separado el arreglo `8665e7f` en la policy del núcleo y su distribución; no
cambió dependencias de producción, lockfiles ni CI.

Históricamente, el PR #13 presentó el PoC para descubrir, resolver y ejecutar
llamadas directas o programas mediante el worker real. El PR #15 integró el PoC
y la corrección en `developer` (`f6e4024e9154cc5e2f547f1b13d1d1a17459c4ee`). La
API y el CLI están en `poc/`; el [README](README.md) contiene comandos y formato
de configuración. Este delta documental sigue local, no se publicó en el PR #13
y no modifica PRs o ramas ni realiza otro merge, promoción o publicación.

## ANCLA T1 — rendimiento acotado

La medición corresponde al snapshot previo fijado, no a una corrida nueva sobre
este candidato documental. En 32 bloques medidos (+8 calentamientos), WORKER fue
+46,26/+45,80 ms frente a DIRECT con Git igualado. Git asíncrono ahorró
−19,57/−20,57 ms en el consumidor; no se atribuye esa mejora al sandbox. P2 sigue
NOT_VERIFIED para el snapshot/experimento T1, sin inferencias allí; un canary T4
posterior midió usage en una sola celda sintética, no una matriz ni un punto de
equilibrio general. La evidencia completa, incluidas las unidades y límites de
carga/perfil, está en [POC](evidence/POC.md#evidencia-ancla-de-rendimiento-en-snapshot-previo-t1)
y [RESEARCH, Parte V](RESEARCH.md#parte-v--ancla-t1-rendimiento-y-decisión).

GO se limita a la tarea fija autorizada y al consumidor acotado medidos. No
establece AUTO ni autoriza cambios del núcleo. Antes de reabrirlos, falta acordar
cobertura equivalente por frontera y presupuesto por tarea, y verificar la
cancelación exigida fuera del handler asíncrono cooperativo. T3 sí
observó denegación simétrica para la misma herramienta registrada sin grant. Pool
sigue opt-in; `exit 139` permanece NOT_VERIFIED. Los gates históricos son
cronológicos: fixture 0/5, base histórica posterior 4/5, gate vigente 5/5 en el
snapshot previo; ese 5/5 no es una verificación del candidato nuevo.

## ANCLA T3–T5 — estado

T3 confirma NO_GO para intercambiar DIRECT y WORKER con el contrato actual; T4
fue un canary sintético inicial con 4/4 respuestas correctas, insuficiente para
atribuir causalidad o fijar un punto de equilibrio. Se conserva el GO local de
ANCLA para el consumidor acotado, y una regla futura queda DEFER. P2 general y
`exit 139` siguen NOT_VERIFIED; pool permanece opt-in. No se cambia el núcleo,
selector, defaults o policy ni se promueve. El detalle y los límites están en
[POC, T3–T5](evidence/POC.md#t3t5--paridad-canary-y-cierre).

## Leer y reproducir

1. [README](README.md): API, CLI, ejemplos y límites.
2. [Evidencia P01–P15](evidence/POC.md) y [recibo reproducible](evidence/poc-verification.json).
3. [Consumo real por agente](evidence/agent-consumption.json), distinto de una matriz del resolver.
4. [RESEARCH.md](RESEARCH.md), Partes IV–V; las partes anteriores conservan historia.

```bash
npm ci
sh research/capability-selection/verify.sh
npm run test:all
```

El recibo histórico registra 30 pruebas nuevas, 55 originales, 220 comparaciones
del esquema, dos typechecks y las pruebas completas del repositorio.
En la base histórica `08c1854` pasaron cuatro de cinco casos. El candidato
con el arreglo `8665e7f` supera los **5/5**, incluido `malformed-safeParse`.
Si el control vigente falla, el verificador completa las comprobaciones
restantes y termina con código 1. El fixture histórico conserva sus cinco
fallos esperados y la copia temporal parcheada pasa los cinco casos.
La revisión independiente encontró una carrera del adaptador native; se corrigió
y otro revisor confirmó el arreglo y la suite, sin hallazgos materiales pendientes.
El [recibo de revisión](evidence/review.json) conserva los hashes y resultados.

## Decisiones que conservar

- El agente pide modo y ruta; el host conserva disponibilidad, permisos, policy,
  aprobaciones y revisión. AUTO no amplía autoridad ni incorpora otro LLM.
- OFF usa el adaptador directo con `withPolicy` y `createAuditLog` del núcleo.
- El runtime local se importa a demanda y se instancia tras revalidar el contexto.
  La fábrica actual importa constructores inline y pool aunque la ruta elegida sea worker.
- La ausencia de inicialización se mide por separado de imports y creación de threads.
  El WASM de Amaro no se cuenta como QuickJS.
- No repetir una escritura con resultado desconocido ni tras error de entrega o cleanup.
- `catalog/patterns.json` es documentación reutilizada, no autoridad ni registry nuevo.

## Pendientes para una etapa autorizada posterior

1. Revisar este candidato. El STOP GATE impide continuar por iniciativa propia.
2. Mantener los cinco casos como control de la policy vigente. Este resultado
   no acredita aptitud para producción.
3. Elegir exports ligeros y comprobar consumo del paquete fuera de este árbol de
   investigación; no prometer hoy instalación o import raíz sin QuickJS.
4. Conectar un host nativo real si existe una necesidad. La simulación actual sólo
   verifica el contrato; el host permanece NOT_VERIFIED.
5. Antes de AUTO o de cambios del núcleo, verificar P2, acordar cobertura
   equivalente por frontera y presupuesto por tarea, y comprobar la cancelación
   exigida fuera del handler asíncrono cooperativo. T3 observó denegación simétrica
   para la misma herramienta registrada sin grant; Git síncrono y rollback no se
   midieron. Mantener pool opt-in y `exit 139` NOT_VERIFIED; evaluar otros backends
   solo si una etapa autorizada lo requiere.

La versión semántica y los exports del paquete no cambian en esta entrega.
