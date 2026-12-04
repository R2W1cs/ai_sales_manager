#!/usr/bin/env node
/**
 * Parallel TypeScript typecheck runner across the monorepo.
 * - Skips `prisma generate` when the generated client is newer than `schema.prisma`.
 * - Builds `@app/shared` once (via `tsc -b`, which also typechecks it).
 * - Runs `@app/api`, `@app/web`, and root `tsconfig.root.json` checks concurrently.
 */

import { existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { ROOT, runBin, runCommand } from "./exec-utils.mjs";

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
  const res = await runCommand("pnpm", ["db:generate"]);
  return { ...res, skipped: false };
}

export async function runTypechecks({ skipPrisma = false, forcePrisma = false } = {}) {
  if (!skipPrisma) {
    const prismaRes = await ensurePrismaGenerated({ force: forcePrisma });
    if (prismaRes.code !== 0) {
      return prismaRes;
    }
  }

  const sharedBuild = await runBin("tsc", ["-b"], {
    cwd: resolve(ROOT, "packages/shared"),
    packageSubdir: "packages/shared",
  });
  if (sharedBuild.code !== 0) {
    return sharedBuild;
  }

  const [apiRes, webRes, rootRes] = await Promise.all([
    runBin("tsc", ["-b"], {
      cwd: resolve(ROOT, "apps/api"),
      packageSubdir: "apps/api",
    }),
    runBin("tsc", ["--noEmit"], {
      cwd: resolve(ROOT, "apps/web"),
      packageSubdir: "apps/web",
    }),
    runBin("tsc", ["-p", "tsconfig.root.json"]),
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
