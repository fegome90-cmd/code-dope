# Glosario

- **Catálogo.** operaciones que el consumidor habilita de forma explícita.
- **Programa guest.** JavaScript suministrado para ejecutar dentro de QuickJS-WASM; llama sólo herramientas host habilitadas por la policy.
- **Host.** Aplicación que suministra las herramientas y controla la política, las credenciales y las aprobaciones.
- **Política (`ToolPolicy`).** Reglas del host que clasifican cada herramienta, validan argumentos y limitan las llamadas.
- **Auditoría (`AuditRecord`).** Registro de una llamada. La decisión de permitirla es independiente de su resultado. Un timeout puede dejar el efecto como `unknown`.
- **Aislamiento (`isolation`).** Modo de ejecución de QuickJS en Node. `worker` usa un hilo nuevo, `pool` reutiliza hilos e `inline` usa el hilo del host.
- **Adaptador MCP.** Servidor que ofrece `code` o el par `search_tools` y `execute` sobre un servidor de origen.
- **Ruta y modo del PoC.** `direct` solicita una operación y `worker` ejecuta un programa. OFF, ON y AUTO expresan la preferencia del consumidor en el [experimento](research/capability-selection/README.md). La política del host sigue vigente en todos los modos.
- **Llamada nativa.** Invocación observada en el host objetivo. Una prueba local no la sustituye.

## Términos históricos

El [bootstrap](docs/roadmap.md#propuesta-histórica-del-bootstrap) proponía un **plan declarativo** de pasos y argumentos y un **recibo** con el estado de cada paso. Para el contrato vigente consulta [la guía de integración](docs/integracion.md).
