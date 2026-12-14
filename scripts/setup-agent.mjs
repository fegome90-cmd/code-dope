import { execFileSync } from "node:child_process";
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repo = realpathSync(fileURLToPath(new URL("../", import.meta.url)));
const cli = process.env.npm_execpath;
const generator = "create-better-t-stack@3.49.6";
const usage = "npm run agent:init -- ../code-dope-agent";

function npm(cwd, args, env = process.env) {
  return execFileSync(process.execPath, [cli, ...args], { cwd, env, timeout: 240_000, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}

function checkTarget(path) {
  if (lstatSync(path, { throwIfNoEntry: false })) throw new Error("El destino ya existe. Usa una carpeta nueva.");
  const parent = realpathSync(dirname(path));
  const rel = relative(repo, parent);
  if (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`)) {
    throw new Error("Elige un destino fuera del clon de Code Dope.");
  }
}

function install(target) {
  checkTarget(target);
  const staging = mkdtempSync(join(dirname(target), ".code-dope-"));
  const project = join(staging, "code-dope-agent");
  try {
    console.log(`Generando proyecto con ${generator}…`);
    const env = { ...process.env, CI: "true", XDG_DATA_HOME: staging, LOCALAPPDATA: staging };
    npm(staging, [
      "exec", "--yes", "--ignore-scripts", "--package", generator, "--", "create-better-t-stack", "create", "code-dope-agent",
      "--frontend", "none", "--backend", "none", "--runtime", "none", "--api", "none", "--auth", "none",
      "--database", "none", "--orm", "none", "--addons", "none", "--examples", "none", "--payments", "none",
      "--db-setup", "none", "--web-deploy", "none", "--server-deploy", "none", "--open", "none",
      "--no-install", "--no-git", "--package-manager", "npm", "--disable-analytics", "--directory-conflict", "error", "--no-render-title",
    ], env);
    const file = join(project, "package.json");
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    if (!manifest.private || !manifest.workspaces?.includes("apps/*")) throw new Error("Proyecto Better-T-Stack inesperado.");
    console.log("Instalando el paquete local y sus dependencias MCP…");
    const [packed] = JSON.parse(npm(repo, ["pack", "--json", "--ignore-scripts", "--pack-destination", project]));
    if (!packed.files.some(f => f.path === "dist/mcp.js")) throw new Error("Falta dist/mcp.js en el paquete.");
    const { devDependencies } = JSON.parse(readFileSync(join(repo, "package.json"), "utf8"));
    manifest.dependencies = {
      ...manifest.dependencies,
      "code-dope": `file:./${packed.filename}`,
      "@modelcontextprotocol/sdk": devDependencies["@modelcontextprotocol/sdk"],
      zod: devDependencies.zod,
    };
    manifest.scripts = {
      start: "node apps/mcp/server.mjs",
      doctor: "node apps/mcp/doctor.mjs",
      config: "node apps/mcp/config.mjs",
    };
    writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
    const app = join(project, "apps/mcp");
    mkdirSync(app, { recursive: true });
    for (const name of ["server.mjs", "doctor.mjs", "config.mjs"]) {
      copyFileSync(join(repo, "scripts/agent", name), join(app, name));
    }
    copyFileSync(join(repo, "docs/agente-local.md"), join(project, "README.md"));
    npm(project, ["install", "--ignore-scripts", "--omit=dev", "--no-audit", "--no-fund"]);
    execFileSync(process.execPath, ["apps/mcp/doctor.mjs"], { cwd: project, timeout: 45_000, stdio: "inherit" });
    checkTarget(target);
    renameSync(project, target);
    console.log(`Listo en ${target}. Para ver la configuración desde esa carpeta usa npm run --silent config -- codex`);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

try {
  const [path, ...extra] = process.argv.slice(2);
  if (!cli || !path || extra.length || path.startsWith("-")) throw new Error(usage);
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 18)) throw new Error("Se necesita Node.js 22.18 o posterior.");
  install(resolve(path));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
