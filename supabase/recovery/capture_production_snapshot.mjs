import { spawn } from 'node:child_process';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const snapshotPath = path.join(
  root,
  'supabase/recovery/production_schema_snapshot.sql'
);
const args = process.argv.slice(2);
const valueFor = (prefix) => args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
const projectRef = valueFor('--project-ref=');
const evidenceDirArg = valueFor('--evidence-dir=');
const dryRun = args.includes('--dry-run');

if (dryRun) {
  if (!projectRef || !/^[a-z0-9]{20}$/.test(projectRef)) {
    console.error('Dry run requires --project-ref=<confirmed-ref>.');
    process.exit(2);
  }
} else if (!projectRef || !/^[a-z0-9]{20}$/.test(projectRef) || !evidenceDirArg) {
  console.error(
    'Usage: node supabase/recovery/capture_production_snapshot.mjs ' +
      '--project-ref=<confirmed-ref> --evidence-dir=<private-directory>'
  );
  process.exit(2);
}

const evidenceDir = evidenceDirArg ? path.resolve(root, evidenceDirArg) : null;
if (!dryRun && !evidenceDir.startsWith(`${path.join(root, 'docs/production-evidence')}${path.sep}`)) {
  console.error('Evidence directory must be under docs/production-evidence/.');
  process.exit(2);
}

const sql = await readFile(snapshotPath, 'utf8');

function splitStatements(input) {
  const statements = [];
  let start = 0;
  let i = 0;
  let state = 'normal';
  let dollarTag = '';

  while (i < input.length) {
    const ch = input[i];
    const next = input[i + 1];

    if (state === 'line-comment') {
      if (ch === '\n') state = 'normal';
      i += 1;
      continue;
    }
    if (state === 'block-comment') {
      if (ch === '*' && next === '/') {
        state = 'normal';
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }
    if (state === 'single-quote') {
      if (ch === "'" && next === "'") {
        i += 2;
      } else if (ch === "'") {
        state = 'normal';
        i += 1;
      } else {
        i += 1;
      }
      continue;
    }
    if (state === 'double-quote') {
      if (ch === '"' && next === '"') {
        i += 2;
      } else if (ch === '"') {
        state = 'normal';
        i += 1;
      } else {
        i += 1;
      }
      continue;
    }
    if (state === 'dollar-quote') {
      if (input.startsWith(dollarTag, i)) {
        i += dollarTag.length;
        state = 'normal';
      } else {
        i += 1;
      }
      continue;
    }

    if (ch === '-' && next === '-') {
      state = 'line-comment';
      i += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      state = 'block-comment';
      i += 2;
      continue;
    }
    if (ch === "'") {
      state = 'single-quote';
      i += 1;
      continue;
    }
    if (ch === '"') {
      state = 'double-quote';
      i += 1;
      continue;
    }
    if (ch === '$') {
      const match = input.slice(i).match(/^\$[A-Za-z_][A-Za-z_0-9]*\$|^\$\$/);
      if (match) {
        dollarTag = match[0];
        state = 'dollar-quote';
        i += dollarTag.length;
        continue;
      }
    }
    if (ch === ';') {
      const statement = input.slice(start, i).trim();
      if (statement) statements.push(statement);
      start = i + 1;
    }
    i += 1;
  }

  const tail = input.slice(start).trim();
  if (tail) statements.push(tail);
  return statements;
}

const statements = splitStatements(sql);
if (statements.length === 0) {
  console.error('Snapshot bundle has no SQL statements.');
  process.exit(2);
}

const executableStatements = statements.map((statement, index) => {
  const normalized = statement.replace(/^(?:\s|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*/g, '');
  if (!/^SELECT\b/i.test(normalized)) {
    console.error(`Refusing non-SELECT statement at position ${index + 1}.`);
    process.exit(2);
  }
  return normalized.trim();
});

if (dryRun) {
  console.log(`Validated ${statements.length} statements; every statement is SELECT-only.`);
  process.exit(0);
}

const secretPatterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b/,
  /\b(?:postgres(?:ql)?):\/\/[^/\s:]+:[^@\s]+@/i,
  /\b(?:password|secret|api[_-]?key|access[_-]?token|service[_-]?role[_-]?key)\s*[:=]\s*(['"])[^'"]{8,}\1/i
];

await mkdir(evidenceDir, { recursive: true, mode: 0o700 });
await chmod(evidenceDir, 0o700);

const manifest = {
  capturedAt: new Date().toISOString(),
  projectRef,
  readOnlyFlag: true,
  sqlFile: 'supabase/recovery/production_schema_snapshot.sql',
  statementCount: statements.length,
  results: []
};

const captured = [];
for (const [index, statement] of executableStatements.entries()) {
  const result = await new Promise((resolve) => {
    const child = spawn(
      'supabase',
      [
        'db',
        'query',
        `--remote=${projectRef}`,
        '--read-only',
        '--output-format',
        'json',
        statement
      ],
      { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }
    );
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.on('error', () => resolve({ code: -1, stdout: '' }));
    child.on('close', (code) => resolve({ code, stdout }));
  });

  if (result.code !== 0) {
    console.error(`Read-only query ${index + 1}/${statements.length} failed; output was not saved.`);
    process.exit(1);
  }

  let payload;
  try {
    payload = JSON.parse(result.stdout);
  } catch {
    console.error(`Read-only query ${index + 1}/${statements.length} returned non-JSON output; output was not saved.`);
    process.exit(1);
  }

  const serialized = JSON.stringify(payload);
  if (secretPatterns.some((pattern) => pattern.test(serialized))) {
    console.error(`Secret-like content detected in query ${index + 1}; refusing to save this result.`);
    process.exit(1);
  }

  const filename = `query-${String(index + 1).padStart(2, '0')}.json`;
  const rowCount = Array.isArray(payload.rows) ? payload.rows.length : null;
  captured.push({ filename, payload, rowCount });
}

for (const result of captured) {
  await writeFile(
    path.join(evidenceDir, result.filename),
    `${JSON.stringify(result.payload, null, 2)}\n`,
    { mode: 0o600, flag: 'wx' }
  );
  manifest.results.push({ filename: result.filename, rowCount: result.rowCount });
}

await writeFile(
  path.join(evidenceDir, 'snapshot-manifest.json'),
  `${JSON.stringify(manifest, null, 2)}\n`,
  { mode: 0o600, flag: 'wx' }
);
console.log(`Completed and saved ${statements.length} read-only catalog queries.`);
