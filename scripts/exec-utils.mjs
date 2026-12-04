import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(__dirname, "..");

/**
 * Resolve a local `.bin` executable (checking package-local first, then repo root),
 * falling back to `pnpm exec`.
 */
export function resolveBin(name, packageSubdir = "") {
  if (packageSubdir) {
    const pkgBin = resolve(ROOT, packageSubdir, "node_modules/.bin", name);
    if (existsSync(pkgBin)) {
      return { command: pkgBin, prefixArgs: [] };
    }
  }
  const rootBin = resolve(ROOT, "node_modules/.bin", name);
  if (existsSync(rootBin)) {
    return { command: rootBin, prefixArgs: [] };
  }
  if (packageSubdir) {
    return { command: "pnpm", prefixArgs: ["-C", resolve(ROOT, packageSubdir), "exec", name] };
  }
  return { command: "pnpm", prefixArgs: ["exec", name] };
}

/**
 * Execute a command without shell interpolation (except on Windows) and return
 * exit code, duration, stdout, and stderr.
 */
export function runCommand(
  command,
  cmdArgs,
  { cwd = ROOT, env = process.env, silent = true } = {},
) {
  return new Promise((resolveResult) => {
    const start = Date.now();
    const proc = spawn(command, cmdArgs, {
      cwd,
      env: { ...env, FORCE_COLOR: "1" },
      shell: process.platform === "win32",
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (data) => {
      const str = data.toString();
      stdout += str;
      if (!silent) process.stdout.write(str);
    });

    proc.stderr.on("data", (data) => {
      const str = data.toString();
      stderr += str;
      if (!silent) process.stderr.write(str);
    });

    proc.on("close", (code) => {
      resolveResult({
        code: code ?? 0,
        durationMs: Date.now() - start,
        stdout,
        stderr,
      });
    });

    proc.on("error", (err) => {
      resolveResult({
        code: 1,
        durationMs: Date.now() - start,
        stdout,
        stderr: err.message,
      });
    });
  });
}

/**
 * Execute a resolved local binary or `pnpm exec` fallback.
 */
export function runBin(name, cmdArgs, options = {}) {
  const { command, prefixArgs } = resolveBin(name, options.packageSubdir ?? "");
  return runCommand(command, [...prefixArgs, ...cmdArgs], options);
}
