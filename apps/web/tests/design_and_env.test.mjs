import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(webDir, "..", "..");

function walkFiles(dir, exts) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

test("web favicons have valid ICO and PNG binary headers", () => {
  const icoPath = path.join(webDir, "public", "favicon.ico");
  const pngPath = path.join(webDir, "public", "favicon.png");

  const icoHeader = fs.readFileSync(icoPath).subarray(0, 4);
  assert.deepEqual(
    [...icoHeader],
    [0x00, 0x00, 0x01, 0x00],
    "favicon.ico must start with ICO signature (00 00 01 00)"
  );

  const pngHeader = fs.readFileSync(pngPath).subarray(0, 8);
  assert.deepEqual(
    [...pngHeader],
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    "favicon.png must start with PNG signature"
  );
});

test("UI components contain no unicode arrows or emojis", () => {
  const targets = [
    path.join(webDir, "src", "components"),
    path.join(webDir, "src", "erp"),
  ];
  const forbiddenRegex = /[\u2190-\u21FF\u2794\u279C\u{1F300}-\u{1FAFF}]/u;
  const violations = [];

  for (const dir of targets) {
    for (const file of walkFiles(dir, [".ts", ".tsx"])) {
      const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (forbiddenRegex.test(line)) {
          violations.push(`${path.relative(repoRoot, file)}:${idx + 1}`);
        }
      });
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Found forbidden unicode arrows or emojis in UI files: ${violations.join(", ")}`
  );
});

test("ERP initial dataset stays empty (zero-mock regression guard)", () => {
  const typesPath = path.join(webDir, "src", "erp", "types.ts");
  const content = fs.readFileSync(typesPath, "utf8");
  const match = content.match(/export const INITIAL_ERP_DATA\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(match, "INITIAL_ERP_DATA export must exist in erp/types.ts");
  const body = match[1];
  assert.ok(!body.includes("id:"), "INITIAL_ERP_DATA must not contain seeded record objects");
});

test("topic-wise Supabase migrations and env templates exist", () => {
  const migrationsDir = path.join(repoRoot, "supabase", "migrations");
  const expectedMigrations = [
    "001_extensions_and_auth_profiles.sql",
    "002_academic_structure.sql",
    "003_people_and_enrollments.sql",
    "004_attendance_exams_timetable.sql",
    "005_notices_and_events.sql",
    "006_indexes.sql",
    "007_rls_policies.sql",
  ];
  for (const file of expectedMigrations) {
    const full = path.join(migrationsDir, file);
    assert.ok(fs.existsSync(full), `Missing migration file: ${file}`);
    assert.ok(fs.statSync(full).size > 100, `Migration file unexpectedly small: ${file}`);
  }
  assert.ok(
    !fs.existsSync(path.join(migrationsDir, "001_erp_schema.sql")),
    "Monolithic 001_erp_schema.sql should stay removed in favor of topic-wise files"
  );

  for (const envFile of [
    ".env.example",
    path.join("apps", "web", ".env.example"),
    path.join("apps", "local-api", ".env.example"),
  ]) {
    assert.ok(
      fs.existsSync(path.join(repoRoot, envFile)),
      `Missing env template: ${envFile}`
    );
  }
});

test("web asset paths are Electron file:// compatible and exist on disk", () => {
  const srcDir = path.join(webDir, "src");
  const publicDir = path.join(webDir, "public");
  const leadingSlashAssets = [];
  const missingAssets = [];

  for (const file of walkFiles(srcDir, [".ts", ".tsx", ".css"])) {
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/["'(]\/assets\//.test(line)) {
        leadingSlashAssets.push(`${path.relative(repoRoot, file)}:${idx + 1}`);
      }
      const matches = line.matchAll(/assets\/3d\/[a-zA-Z0-9_.-]+/g);
      for (const m of matches) {
        const assetPath = path.join(publicDir, m[0]);
        if (!fs.existsSync(assetPath)) {
          missingAssets.push(`${path.relative(repoRoot, file)}:${idx + 1} -> ${m[0]}`);
        }
      }
    });
  }

  assert.deepEqual(
    leadingSlashAssets,
    [],
    `Found leading-slash /assets/ paths that break under Electron file://: ${leadingSlashAssets.join(", ")}`
  );
  assert.deepEqual(
    missingAssets,
    [],
    `Found missing referenced public assets: ${missingAssets.join(", ")}`
  );
});

test("Python requirements files include core RAG and diagnostics packages", () => {
  for (const reqFile of [
    "requirements.txt",
    path.join("apps", "local-api", "requirements.txt"),
  ]) {
    const content = fs.readFileSync(path.join(repoRoot, reqFile), "utf8");
    for (const pkg of ["fastapi", "aiosqlite", "lancedb", "pyarrow", "psutil", "pypdf", "python-docx", "python-pptx"]) {
      assert.ok(
        new RegExp(`^${pkg}([>=<\\[]|\\s|$)`, "m").test(content),
        `${reqFile} is missing required dependency: ${pkg}`
      );
    }
  }
});

test("web shell is strictly air-gapped with no CDN fonts or legacy NEXT_PUBLIC_ env vars", () => {
  const indexHtml = fs.readFileSync(path.join(webDir, "index.html"), "utf8");
  assert.ok(
    !indexHtml.includes("fonts.googleapis.com") && !indexHtml.includes("fonts.gstatic.com"),
    "index.html must not load external Google Fonts CDN links in air-gapped mode"
  );

  const legacyRefs = [];
  for (const file of walkFiles(path.join(webDir, "src"), [".ts", ".tsx"])) {
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (line.includes("NEXT_PUBLIC_")) {
        legacyRefs.push(`${path.relative(repoRoot, file)}:${idx + 1}`);
      }
    });
  }
  assert.deepEqual(
    legacyRefs,
    [],
    `Found legacy NEXT_PUBLIC_ env references in Vite app: ${legacyRefs.join(", ")}`
  );
});

test("Electron desktop container auto-generates per-session local API token", () => {
  const daemonJs = fs.readFileSync(path.join(repoRoot, "apps", "desktop", "src", "daemon.js"), "utf8");
  const mainJs = fs.readFileSync(path.join(repoRoot, "apps", "desktop", "src", "main.js"), "utf8");
  const preloadJs = fs.readFileSync(path.join(repoRoot, "apps", "desktop", "src", "preload.js"), "utf8");
  const apiTs = fs.readFileSync(path.join(webDir, "src", "lib", "api.ts"), "utf8");

  assert.ok(daemonJs.includes("randomBytes(32)"), "daemon.js must generate a random local API token");
  assert.ok(daemonJs.includes("AXIOM_REQUIRE_AUTH"), "daemon.js must enable AXIOM_REQUIRE_AUTH for spawned backend");
  assert.ok(daemonJs.includes("AXIOM_LOCAL_API_TOKEN"), "daemon.js must pass AXIOM_LOCAL_API_TOKEN to backend");
  assert.ok(mainJs.includes("daemon:get-api-token"), "main.js must expose origin-checked token IPC");
  assert.ok(preloadJs.includes("getLocalApiToken"), "preload.js must expose getLocalApiToken");
  assert.ok(apiTs.includes("X-Axiom-Local-Token"), "api.ts must forward X-Axiom-Local-Token when provided by desktop shell");
});
