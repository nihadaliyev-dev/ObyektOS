/**
 * Start / stop / check the project-local PostgreSQL cluster in ./.pgdata (port 5434).
 *
 *   npm run db:start   — start (creates nothing; run scripts/local-db.mjs init once to create the cluster)
 *   npm run db:stop    — stop
 *   npm run db:status  — show status
 *
 * Uses the PostgreSQL binaries from PG_BIN, or the default Windows install of PostgreSQL 18/17/16.
 * pg_ctl is spawned detached with ignored stdio so the server outlives this script's terminal.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PORT = process.env.LOCAL_PG_PORT ?? "5434";
const DATA_DIR = path.resolve(".pgdata");
const exe = (name) => (process.platform === "win32" ? `${name}.exe` : name);

function findBin() {
  const candidates = [
    process.env.PG_BIN,
    ...["18", "17", "16"].map((v) => `C:\\Program Files\\PostgreSQL\\${v}\\bin`),
    "/usr/lib/postgresql/18/bin",
    "/usr/lib/postgresql/17/bin",
    "/opt/homebrew/bin",
    "/usr/local/bin",
  ].filter(Boolean);
  const found = candidates.find((dir) => existsSync(path.join(dir, exe("pg_ctl"))));
  if (!found) {
    console.error("PostgreSQL binaries not found. Set PG_BIN to the folder containing pg_ctl.");
    process.exit(1);
  }
  return found;
}

const bin = findBin();
const pgCtl = path.join(bin, exe("pg_ctl"));
const command = process.argv[2] ?? "status";

if (command === "init") {
  if (existsSync(path.join(DATA_DIR, "PG_VERSION"))) {
    console.log(".pgdata already initialized.");
  } else {
    const dir = mkdtempSync(path.join(tmpdir(), "obyektos-"));
    const pwfile = path.join(dir, "pw");
    writeFileSync(pwfile, "obyektos");
    const r = spawnSync(path.join(bin, exe("initdb")), ["-D", DATA_DIR, "-U", "obyektos", `--pwfile=${pwfile}`, "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C"], { stdio: "inherit" });
    rmSync(dir, { recursive: true, force: true });
    if (r.status !== 0) process.exit(r.status ?? 1);
    console.log(`Initialized. Run "npm run db:start", then create the database: createdb -h localhost -p ${PORT} -U obyektos obyektos`);
  }
} else if (command === "start") {
  const status = spawnSync(pgCtl, ["-D", DATA_DIR, "status"], { encoding: "utf8" });
  if (status.status === 0) {
    console.log(`PostgreSQL already running on port ${PORT}.`);
  } else {
    const child = spawn(pgCtl, ["-D", DATA_DIR, "-l", path.join(DATA_DIR, "server.log"), "-o", `-p ${PORT} -c listen_addresses=localhost`, "start"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();
    // Wait until the server accepts connections.
    const isReady = path.join(bin, exe("pg_isready"));
    for (let i = 0; i < 30; i++) {
      if (spawnSync(isReady, ["-h", "localhost", "-p", PORT]).status === 0) {
        console.log(`PostgreSQL running on port ${PORT}.`);
        process.exit(0);
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    console.error("PostgreSQL did not become ready — see .pgdata/server.log");
    process.exit(1);
  }
} else if (command === "stop") {
  const r = spawnSync(pgCtl, ["-D", DATA_DIR, "stop", "-m", "fast"], { stdio: "inherit" });
  process.exit(r.status ?? 0);
} else {
  const r = spawnSync(pgCtl, ["-D", DATA_DIR, "status"], { stdio: "inherit" });
  process.exit(r.status ?? 0);
}
