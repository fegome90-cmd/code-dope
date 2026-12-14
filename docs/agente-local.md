# Code Dope con Better-T-Stack

El instalador crea un proyecto privado e independiente para un cliente MCP local. Desde la raíz de un clon de confianza de Code Dope, usa Node 24 y npm 11. La carpeta de destino debe ser nueva y su directorio padre debe existir fuera del clon.

```bash
npm run agent:init -- ../code-dope-agent
cd ../code-dope-agent
npm run doctor
```

El comando usa [create-better-t-stack](https://better-t-stack.dev/docs/cli) 3.49.6 con npm, sin interfaz web, base de datos, despliegue ni Git. Requiere acceso al registro npm. Empaqueta el contenido local de Code Dope con su distribución compilada. Instala el archivo `.tgz` y las dependencias MCP sin scripts de instalación. Conserva el archivo junto a `package-lock.json` para poder repetir la instalación con `npm ci --omit=dev --ignore-scripts`.

La instalación se prepara en una carpeta temporal junto al destino. El diagnóstico conecta un cliente, busca la herramienta `code`, confirma que la quinta llamada supera el límite, consulta el catálogo en un programa nuevo y comprueba el rechazo de una herramienta inexistente. El instalador entrega el directorio después de pasar esta prueba. Si el destino ya existe, se detiene sin reemplazarlo.

## Conectar el cliente

Desde el directorio generado, elige el comando de tu cliente. Cada uno imprime un fragmento con las rutas absolutas del Node en uso y del servidor. Revisa las rutas antes de agregar la entrada `code-dope` a tu configuración. Conserva las entradas de otros servidores y evita duplicar la clave. Vuelve a generar el fragmento si mueves el proyecto o cambias de instalación de Node.

| Cliente local | Comando | Dónde integrar la entrada |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/mcp/) | `npm run --silent config -- codex` | Sección `mcp_servers.code-dope` en `config.toml` |
| [Claude Code](https://code.claude.com/docs/en/mcp) | `npm run --silent config -- claude` | Clave `mcpServers` en `.mcp.json` |
| [OpenCode v2](https://opencode.ai/docs/mcp-servers) | `npm run --silent config -- opencode` | Clave `mcp.servers` en `opencode.jsonc` |

El cliente arranca Node directamente por stdio. Los mensajes de npm en la salida estándar pueden interferir con el protocolo. La configuración local no registra un conector remoto para ChatGPT.

## Verificar el primer uso

Pide al agente que use la herramienta `code` de Code Dope para obtener el patrón de paginación. Este programa debe devolver `["paginate"]`.

```js
async () => (await codemode.patterns({})).filter(p => p.id === "paginate").map(p => p.id)
```

El servidor solo habilita la lectura de identificadores, tareas y referencias del catálogo empaquetado. Admite hasta cuatro llamadas por programa. Las referencias son texto. El programa no recibe herramientas de lectura del disco, red ni escritura. Para adaptar las herramientas a otro dominio, revisa el catálogo y la política de `apps/mcp/server.mjs` en el proyecto generado. Usa únicamente programas de confianza en este piloto local.

## Worker y Pool

Worker es el modo predeterminado. Para probar Pool y generar su configuración, añade el argumento `pool`.

```bash
npm run doctor -- pool
npm run --silent config -- codex pool
```

Pool usa dos workers, una cola de ocho trabajos y un máximo de 100 usos por worker. La causa de la caída histórica con salida 139 sigue abierta. Ante una caída conserva los registros y vuelve a generar la entrada sin `pool`. Reinicia la conexión del cliente.

## Actualizar o retirar

Para actualizar, crea un segundo directorio desde la revisión deseada, valida el diagnóstico y cambia la entrada del cliente. Conserva el anterior para poder volver atrás. Para retirar el servidor, quita solo su entrada, cierra la conexión y elimina la carpeta generada después de guardar tus cambios. El instalador no modifica la configuración de los clientes ni instala ejecutables globales.
