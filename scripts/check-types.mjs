#!/usr/bin/env node
/**
 * Parallel TypeScript typecheck runner across the monorepo.
 * - Skips `prisma generate` when the generated client is newer than `schema.prisma`.
 * - Builds `@app/shared` once (via `tsc -b`, which also typechecks it).
 * - Runs `@app/api`, `@app/web`, and root `tsconfig.root.json` checks concurrently.
 */

import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

function resolveTsc(pkgDir = ROOT) {
  const pkgBin = resolve(pkgDir, "node_modules/.bin/tsc");
  if (existsSync(pkgBin)) return pkgBin;
  const rootBin = resolve(ROOT, "node_modules/.bin/tsc");
  return existsSync(rootBin) ? rootBin : null;
}

function runProc(command, args, { cwd = ROOT } = {}) {
  return new Promise((resolveResult) => {
    const proc = spawn(command, args, {
      cwd,
      env: { ...process.env, FORCE_COLOR: "1" },
      shell: process.platform === "win32",
    });

    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    proc.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    proc.on("close", (code) => {
      resolveResult({ code: code ?? 0, stdout, stderr });
    });
    proc.on("error", (err) => {
      resolveResult({ code: 1, stdout, stderr: err.message });
    });
  });
}

function isPrismaClientStale() {
  const schemaPath = resolve(ROOT, "apps/api/prisma/schema.prisma");
  const configPath = resolve(ROOT, "apps/api/prisma.config.ts");
  if (!existsSync(schemaPath)) return false;

  try {
    const apiPkgUrl = new URL("../apps/api/package.json", import.meta.url);
    const req = createRequire(apiPkgUrl);
    const prismaPkgPath = req.resolve("@prisma/client/package.json");
    const generatedClientDts = resolve(dirname(prismaPkgPath), "../../.prisma/client/index.d.ts");
    if (!existsSync(generatedClientDts)) return true;

    const generatedMtime = statSync(generatedClientDts).mtimeMs;
    const schemaMtime = statSync(schemaPath).mtimeMs;
    const configMtime = existsSync(configPath) ? statSync(configPath).mtimeMs : 0;
    return generatedMtime < Math.max(schemaMtime, configMtime);
  } catch {
    return true;
  }
}

export async function ensurePrismaGenerated({ force = false } = {}) {
  if (!force && !isPrismaClientStale()) {
    return { code: 0, skipped: true, stdout: "", stderr: "" };
  }
  const res = await runProc("pnpm", ["db:generate"]);
  return { ...res, skipped: false };
}

export async function runTypechecks({ skipPrisma = false, forcePrisma = false } = {}) {
  if (!skipPrisma) {
    const prismaRes = await ensurePrismaGenerated({ force: forcePrisma });
    if (prismaRes.code !== 0) {
      return prismaRes;
    }
  }

  const sharedDir = resolve(ROOT, "packages/shared");
  const apiDir = resolve(ROOT, "apps/api");
  const webDir = resolve(ROOT, "apps/web");

  const sharedTsc = resolveTsc(sharedDir);
  const sharedBuild = sharedTsc
    ? await runProc(sharedTsc, ["-b"], { cwd: sharedDir })
    : await runProc("pnpm", ["--filter", "@app/shared", "build"]);
  if (sharedBuild.code !== 0) {
    return sharedBuild;
  }

  const apiTsc = resolveTsc(apiDir);
  const webTsc = resolveTsc(webDir);
  const rootTsc = resolveTsc(ROOT);

  const [apiRes, webRes, rootRes] = await Promise.all([
    apiTsc
      ? runProc(apiTsc, ["-b"], { cwd: apiDir })
      : runProc("pnpm", ["--filter", "@app/api", "check-types"]),
    webTsc
      ? runProc(webTsc, ["--noEmit"], { cwd: webDir })
      : runProc("pnpm", ["--filter", "@app/web", "check-types"]),
    rootTsc
      ? runProc(rootTsc, ["-p", "tsconfig.root.json"], { cwd: ROOT })
      : runProc("pnpm", ["check:types:root"]),
  ]);

  const failed = [apiRes, webRes, rootRes].filter((r) => r.code !== 0);
  if (failed.length > 0) {
    return {
      code: 1,
      stdout: failed.map((f) => f.stdout).join("\n"),
      stderr: failed.map((f) => f.stderr).join("\n"),
    };
  }

  return {
    code: 0,
    stdout: [sharedBuild.stdout, apiRes.stdout, webRes.stdout, rootRes.stdout].join(""),
    stderr: "",
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const forcePrisma = process.argv.includes("--force-prisma");
  const result = await runTypechecks({ forcePrisma });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  process.exit(result.code);
}
