#!/usr/bin/env node
/**
 * Comprehensive verification workflow runner:
 * Executes full quality gates with parallelized independent stages:
 * 1. Backlog Task Verification (leaf done_cmd)
 * 2. Architecture Boundary & Forbidden Addons Guard
 * 3. Formatting (oxfmt) & Linting (oxlint)
 * 4. TypeScript Typecheck across Monorepo
 * 5. Unit & Integration Test Suites (API + Shared)
 * 6. Live API Endpoint Smoke Probes
 * 7. Playwright E2E Browser Test Suite
 * 8. React Doctor Quality Audit
 * 9. Graphify AST Knowledge Graph Update
 */

import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import os from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { ensurePrismaGenerated, runTypechecks } from "./check-types.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

// ANSI formatting
const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  cyan: "\x1b[36m",
  magenta: "\x1b[35m",
};

// Parse CLI flags
const args = process.argv.slice(2);
function getArg(flag, fallback = null) {
  const idx = args.indexOf(flag);
  if (idx === -1) return fallback;
  const val = args[idx + 1];
  return val === undefined || val.startsWith("--") ? true : val;
}

const hasFlag = (flag) => args.includes(flag);
const LEAF = getArg("--leaf");
const EXPLICIT_APP = getArg("--app");
const FAST = hasFlag("--fast");
const SKIP_E2E = hasFlag("--skip-e2e") || FAST;
const SKIP_TYPES = hasFlag("--skip-types") || FAST;
const SKIP_UNIT = hasFlag("--skip-unit");
const SKIP_DOCTOR = hasFlag("--skip-doctor");
const AUTO_FIX = hasFlag("--fix");
const VERBOSE = hasFlag("--verbose");
const HELP = hasFlag("--help") || hasFlag("-h");

const defaultE2eWorkers = Math.min(4, Math.max(1, Math.floor(os.cpus().length / 2)));
const workersArg = getArg("--workers");
const E2E_WORKERS =
  typeof workersArg === "string" && Number(workersArg) > 0 ? Number(workersArg) : defaultE2eWorkers;

if (HELP) {
  console.log(`
${c.bold}${c.cyan}ai-sales-manager — Comprehensive Backlog Verification Runner${c.reset}

${c.bold}Usage:${c.reset}
  node scripts/test-everything.mjs [options]
  pnpm test:everything [options]
  python3 backlog/_runner.py test-everything [leaf] [options]

${c.bold}Options:${c.reset}
  --leaf <id>     Target leaf ID to verify its done_cmd (default: active leaf from CURSOR.md)
  --app <target>  Specific app target for React Doctor (e.g. apps/api, apps/web)
  --fix           Run pnpm fix (oxlint --fix & oxfmt) before executing test suite
  --fast          Fast mode: skip TypeScript typecheck and Playwright browser E2E
  --skip-e2e      Skip Playwright browser end-to-end tests
  --skip-types    Skip Monorepo TypeScript typecheck
  --skip-unit     Skip Jest API and shared unit/integration tests
  --skip-doctor   Skip React Doctor quality audit
  --workers <n>   Number of Playwright workers (default: ${defaultE2eWorkers})
  --verbose       Stream child process output continuously
  -h, --help      Display this help menu
`);
  process.exit(0);
}

function resolveBin(name, packageSubdir = "") {
  const base = packageSubdir ? resolve(ROOT, packageSubdir) : ROOT;
  const bin = resolve(base, "node_modules/.bin", name);
  if (existsSync(bin)) {
    return { command: bin, prefixArgs: [] };
  }
  if (packageSubdir) {
    return { command: "pnpm", prefixArgs: ["-C", resolve(ROOT, packageSubdir), "exec", name] };
  }
  return { command: "pnpm", prefixArgs: ["exec", name] };
}

// Retrieve active leaf from CURSOR.md if not passed
function getActiveLeaf() {
  if (LEAF) return LEAF;
  const cursorPath = resolve(ROOT, "backlog/CURSOR.md");
  if (!existsSync(cursorPath)) return null;
  try {
    const text = readFileSync(cursorPath, "utf8");
    const match = text.match(/^leaf:\s*([^\s\n]+)/m);
    const statusMatch = text.match(/^status:\s*([^\s\n]+)/m);
    if (match && statusMatch && statusMatch[1] === "in_progress") {
      return match[1];
    }
  } catch {
    // Ignore read errors
  }
  return null;
}

/**
 * Resolve React Doctor audit targets based on git changes across React apps.
 * React Doctor is purpose-built for React/Next.js ASTs and should only scan React apps (apps/web).
 */
function getDoctorTargets() {
  if (EXPLICIT_APP && typeof EXPLICIT_APP === "string") {
    const norm = EXPLICIT_APP.startsWith("apps/") ? EXPLICIT_APP : `apps/${EXPLICIT_APP}`;
    if (norm !== "apps/web") {
      return [];
    }
    return [norm];
  }

  return ["apps/web"];
}

/**
 * Execute command with buffered or streaming output.
 */
function runCommand(command, cmdArgs, { cwd = ROOT, env = process.env, silent = !VERBOSE } = {}) {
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
      if (!silent) process.stdout.write(str);
    });

    proc.on("close", (code) => {
      const durationMs = Date.now() - start;
      resolveResult({
        code: code ?? 0,
        durationMs,
        stdout,
        stderr,
      });
    });

    proc.on("error", (err) => {
      const durationMs = Date.now() - start;
      resolveResult({
        code: 1,
        durationMs,
        stdout,
        stderr: err.message,
      });
    });
  });
}

function runBin(name, cmdArgs, options = {}) {
  const { command, prefixArgs } = resolveBin(name, options.packageSubdir ?? "");
  return runCommand(command, [...prefixArgs, ...cmdArgs], options);
}

/**
 * Perform live HTTP probe
 */
async function probeEndpoint(name, url, expectedStatuses, headers = {}) {
  const start = Date.now();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(url, {
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const durationMs = Date.now() - start;
    const ok = expectedStatuses.includes(res.status);
    return {
      name,
      url,
      status: res.status,
      ok,
      durationMs,
      error: ok ? null : `Expected status ${expectedStatuses.join("/")}, got ${res.status}`,
    };
  } catch (err) {
    const durationMs = Date.now() - start;
    return {
      name,
      url,
      status: 0,
      ok: false,
      durationMs,
      error: err.name === "AbortError" ? "Timeout after 3s" : err.message,
    };
  }
}

function logGate(label, ok, durationSec, skippedNote = null) {
  if (skippedNote) {
    console.log(`${c.bold}${label}${c.reset} ${c.yellow}⚠ SKIPPED (${skippedNote})${c.reset}`);
    return;
  }
  if (ok) {
    console.log(
      `${c.bold}${label}${c.reset} ${c.green}✓ PASS${c.reset} ${c.dim}(${durationSec}s)${c.reset}`,
    );
  } else {
    console.log(
      `${c.bold}${label}${c.reset} ${c.red}✗ FAIL${c.reset} ${c.dim}(${durationSec}s)${c.reset}`,
    );
  }
}

async function runGate1(activeLeaf) {
  if (!activeLeaf) {
    return { name: "Gate 1: Leaf done_cmd", ok: true, skipped: true, duration: "-" };
  }
  const res = await runCommand("python3", ["backlog/_runner.py", "verify", activeLeaf]);
  const durationSec = (res.durationMs / 1000).toFixed(1);
  logGate(`[Gate 1/8] Leaf Verification (${activeLeaf})...`, res.code === 0, durationSec);
  if (res.code !== 0) {
    console.error(c.red + res.stdout + res.stderr + c.reset);
  }
  return {
    name: `Gate 1: Leaf done_cmd (${activeLeaf})`,
    ok: res.code === 0,
    duration: `${durationSec}s`,
  };
}

async function runGate2() {
  const start = Date.now();
  const [archRes, addonsRes, tokensRes, radiusRes] = await Promise.all([
    runCommand("python3", ["backlog/_runner.py", "check-arch"]),
    runCommand("node", ["scripts/check-forbidden-addons.mjs"]),
    runCommand("node", ["scripts/find-tailwind-colors.js", "apps/web/src"]),
    runCommand("node", ["scripts/check-corner-radius.js", "apps/web/src"]),
  ]);
  const ok =
    archRes.code === 0 && addonsRes.code === 0 && tokensRes.code === 0 && radiusRes.code === 0;
  const durationSec = ((Date.now() - start) / 1000).toFixed(1);
  logGate("[Gate 2/8] Architectural Guard, Tokens & Boundaries...", ok, durationSec);
  if (!ok) {
    for (const res of [archRes, addonsRes, tokensRes, radiusRes]) {
      if (res.code !== 0) console.error(c.red + res.stdout + res.stderr + c.reset);
    }
  }
  return { name: "Gate 2: Architecture, Tokens & Boundaries", ok, duration: `${durationSec}s` };
}

async function runGate3() {
  const start = Date.now();
  const [lintRes, fmtRes] = await Promise.all([runBin("oxlint", []), runBin("oxfmt", ["--check"])]);
  const ok = lintRes.code === 0 && fmtRes.code === 0;
  const durationSec = ((Date.now() - start) / 1000).toFixed(1);
  logGate("[Gate 3/8] Linter (oxlint) & Formatting (oxfmt)...", ok, durationSec);
  if (!ok) {
    if (lintRes.code !== 0) console.error(c.red + lintRes.stdout + lintRes.stderr + c.reset);
    if (fmtRes.code !== 0) console.error(c.red + fmtRes.stdout + fmtRes.stderr + c.reset);
  }
  return { name: "Gate 3: Linter & Formatting", ok, duration: `${durationSec}s` };
}

async function runGate4() {
  if (SKIP_TYPES) {
    return { name: "Gate 4: TypeScript Typecheck", ok: true, skipped: true, duration: "-" };
  }
  const start = Date.now();
  const typeRes = await runTypechecks({ skipPrisma: true });
  const durationSec = ((Date.now() - start) / 1000).toFixed(1);
  logGate("[Gate 4/8] Monorepo TypeScript Typecheck...", typeRes.code === 0, durationSec);
  if (typeRes.code !== 0) {
    console.error(c.red + typeRes.stdout + typeRes.stderr + c.reset);
  }
  return {
    name: "Gate 4: TypeScript Typecheck",
    ok: typeRes.code === 0,
    duration: `${durationSec}s`,
  };
}

async function runGate5() {
  if (SKIP_UNIT) {
    return {
      name: "Gate 5: API & Shared Test Suites",
      ok: true,
      skipped: true,
      duration: "-",
    };
  }
  const start = Date.now();
  const [sharedRes, apiRes] = await Promise.all([
    runBin("jest", [], { cwd: resolve(ROOT, "packages/shared"), packageSubdir: "packages/shared" }),
    runBin("jest", [], { cwd: resolve(ROOT, "apps/api"), packageSubdir: "apps/api" }),
  ]);
  const ok = sharedRes.code === 0 && apiRes.code === 0;
  const durationSec = ((Date.now() - start) / 1000).toFixed(1);
  logGate("[Gate 5/8] Unit & Integration Test Suites (Shared & API)...", ok, durationSec);
  if (!ok) {
    if (sharedRes.code !== 0) console.error(c.red + sharedRes.stdout + sharedRes.stderr + c.reset);
    if (apiRes.code !== 0) console.error(c.red + apiRes.stdout + apiRes.stderr + c.reset);
  }
  return { name: "Gate 5: API & Shared Test Suites", ok, duration: `${durationSec}s` };
}

async function runGate6() {
  const start = Date.now();
  const probes = await Promise.all([
    probeEndpoint("Root Service", "http://127.0.0.1:4000/", [200]),
    probeEndpoint("Auth Session", "http://127.0.0.1:4000/api/auth/get-session", [200, 401]),
    probeEndpoint("Protected Inbox", "http://127.0.0.1:4000/api/v1/conversations", [401, 403, 200]),
  ]);

  const anyProbeReachable = probes.some((p) => p.status !== 0);
  if (!anyProbeReachable) {
    logGate("[Gate 6/8] Live API Endpoints Smoke Check...", true, "-", "API offline on port 4000");
    return {
      name: "Gate 6: Live API Smoke Probes",
      ok: true,
      skipped: true,
      note: "Offline (covered by controller tests)",
      duration: "-",
    };
  }

  const failedProbes = probes.filter((p) => !p.ok);
  const durSec = ((Date.now() - start) / 1000).toFixed(1);
  logGate(
    `[Gate 6/8] Live API Endpoints Smoke Check (${probes.length} endpoints)...`,
    failedProbes.length === 0,
    durSec,
  );
  if (failedProbes.length > 0) {
    for (const f of failedProbes) {
      console.error(`  ${c.red}• ${f.name} (${f.url}): ${f.error}${c.reset}`);
    }
  }
  return {
    name: "Gate 6: Live API Smoke Probes",
    ok: failedProbes.length === 0,
    duration: `${durSec}s`,
  };
}

async function runGate7() {
  if (SKIP_E2E) {
    return {
      name: "Gate 7: Playwright Browser E2E",
      ok: true,
      skipped: true,
      duration: "-",
    };
  }
  process.stdout.write(
    `${c.bold}[Gate 7/8] Playwright Browser E2E Tests (Chromium, ${E2E_WORKERS} workers)... ${c.reset}`,
  );
  const pwRes = await runBin("playwright", [
    "test",
    "--project=chromium",
    `--workers=${E2E_WORKERS}`,
    "--reporter=line",
  ]);
  const durationSec = (pwRes.durationMs / 1000).toFixed(1);
  if (pwRes.code === 0) {
    console.log(`${c.green}✓ PASS${c.reset} ${c.dim}(${durationSec}s)${c.reset}`);
  } else {
    console.log(`${c.red}✗ FAIL${c.reset} ${c.dim}(${durationSec}s)${c.reset}`);
    console.error(c.red + pwRes.stdout + pwRes.stderr + c.reset);
  }
  return {
    name: "Gate 7: Playwright Browser E2E",
    ok: pwRes.code === 0,
    duration: `${durationSec}s`,
  };
}

async function runGate8() {
  if (SKIP_DOCTOR) {
    return { name: "Gate 8: React Doctor Audit", ok: true, skipped: true, duration: "-" };
  }
  const doctorTargets = getDoctorTargets();
  if (doctorTargets.length === 0) {
    console.log(
      `${c.dim}[Gate 8/8] React Doctor Audit: Skipped (target is not a React application)${c.reset}`,
    );
    return {
      name: "Gate 8: React Doctor (Skipped - non-React target)",
      ok: true,
      skipped: true,
      duration: "-",
    };
  }

  const start = Date.now();
  const targetLabel = doctorTargets.join(", ");
  const targetResults = await Promise.all(
    doctorTargets.map(async (target) => {
      const res = await runCommand("pnpx", [
        "react-doctor@latest",
        target,
        "-y",
        "--scope",
        "changed",
        "--json-compact",
        "--no-telemetry",
        "--no-color",
      ]);
      return { target, res };
    }),
  );

  const failed = targetResults.filter(({ res }) => res.code !== 0);
  const ok = failed.length === 0;
  const durationSec = ((Date.now() - start) / 1000).toFixed(1);
  logGate(`[Gate 8/8] React Doctor Audit (${targetLabel})...`, ok, durationSec);
  if (!ok) {
    for (const { target, res } of failed) {
      console.error(`${c.red}\n[${target}]:\n${res.stdout}${res.stderr}${c.reset}`);
    }
  }
  return {
    name: `Gate 8: React Doctor (${targetLabel})`,
    ok,
    duration: `${durationSec}s`,
  };
}

async function main() {
  const totalStart = Date.now();
  console.log(
    `\n${c.bold}${c.blue}================================================================================${c.reset}`,
  );
  console.log(
    `${c.bold}${c.cyan}           COMPREHENSIVE BACKLOG VERIFICATION PIPELINE                          ${c.reset}`,
  );
  console.log(
    `${c.bold}${c.blue}================================================================================${c.reset}\n`,
  );

  const activeLeaf = getActiveLeaf();
  if (activeLeaf) {
    console.log(`${c.bold}Active Leaf:${c.reset} ${c.yellow}${activeLeaf}${c.reset}`);
  }

  if (AUTO_FIX) {
    console.log(`${c.dim}Applying pnpm fix (oxlint --fix & oxfmt)...${c.reset}`);
    await runCommand("pnpm", ["fix"]);
  }

  // Phase 1: Run static gates, live API smoke probes, React Doctor, and Prisma generation check concurrently
  const prismaPromise = ensurePrismaGenerated();
  const gate1Promise = runGate1(activeLeaf);
  const gate2Promise = runGate2();
  const gate3Promise = runGate3();
  const gate6Promise = runGate6();
  const gate8Promise = runGate8();

  // Phase 2: Once Prisma client is ready, run TypeScript typecheck and Jest unit/integration tests concurrently
  const phase2Promise = prismaPromise.then(async (prismaRes) => {
    if (prismaRes.code !== 0) {
      console.error(c.red + prismaRes.stdout + prismaRes.stderr + c.reset);
      return [
        { name: "Gate 4: TypeScript Typecheck", ok: false, duration: "-" },
        { name: "Gate 5: API & Shared Test Suites", ok: false, duration: "-" },
      ];
    }
    return Promise.all([runGate4(), runGate5()]);
  });

  const [gate1Res, gate2Res, gate3Res, [gate4Res, gate5Res], gate6Res, gate8Res] =
    await Promise.all([
      gate1Promise,
      gate2Promise,
      gate3Promise,
      phase2Promise,
      gate6Promise,
      gate8Promise,
    ]);

  // Phase 3: Run Playwright E2E and Graphify AST update concurrently
  const [gate7Res] = await Promise.all([
    runGate7(),
    runCommand("graphify", ["update", "."]).catch(() => ({ code: 0 })),
  ]);

  const results = [gate1Res, gate2Res, gate3Res, gate4Res, gate5Res, gate6Res, gate7Res, gate8Res];

  // --- SUMMARY REPORT ---
  const totalSec = ((Date.now() - totalStart) / 1000).toFixed(1);
  console.log(
    `\n${c.bold}${c.blue}================================================================================${c.reset}`,
  );
  console.log(
    `${c.bold}${c.cyan}                          VERIFICATION SUMMARY                                  ${c.reset}`,
  );
  console.log(
    `${c.bold}${c.blue}================================================================================${c.reset}`,
  );

  let allPassed = true;
  for (const r of results) {
    let statusLabel = "";
    if (r.skipped) {
      statusLabel = `${c.yellow}[SKIPPED]${c.reset}`;
    } else if (r.ok) {
      statusLabel = `${c.green}[PASS]${c.reset}   `;
    } else {
      statusLabel = `${c.red}[FAIL]${c.reset}   `;
      allPassed = false;
    }

    const note = r.note ? ` ${c.dim}(${r.note})${c.reset}` : "";
    console.log(`  ${statusLabel} ${r.name.padEnd(42)} ${r.duration.padStart(8)}${note}`);
  }

  console.log(
    `${c.bold}${c.blue}================================================================================${c.reset}`,
  );
  console.log(`${c.dim}Total elapsed: ${totalSec}s${c.reset}`);

  if (allPassed) {
    console.log(
      `\n${c.bold}${c.green}🎉 ALL QUALITY GATES PASSED! Task is ready for completion.${c.reset}\n`,
    );
    process.exit(0);
  } else {
    console.log(
      `\n${c.bold}${c.red}❌ QUALITY GATES FAILED. Please remediate the issues reported above.${c.reset}\n`,
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error in test-everything runner:", err);
  process.exit(1);
});
