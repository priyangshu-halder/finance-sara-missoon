import { existsSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const allowUnreachable = process.argv.includes("--allow-unreachable");

const hasEnvFile = existsSync(path.resolve(process.cwd(), ".env"));

if (!process.env.DATABASE_URL && !hasEnvFile) {
  console.log("[auto-migrate] DATABASE_URL is not set; skipping automatic migrations.");
  process.exit(0);
}

const binName = process.platform === "win32" ? "prisma.cmd" : "prisma";
const prismaBin = path.resolve(process.cwd(), "node_modules", ".bin", binName);

if (!existsSync(prismaBin)) {
  console.warn("[auto-migrate] Prisma CLI not found in node_modules; skipping automatic migrations.");
  process.exit(0);
}

console.log("[auto-migrate] Applying pending Prisma migrations...");

const result = spawnSync(prismaBin, ["migrate", "deploy"], {
  encoding: "utf8",
  env: process.env,
  stdio: "pipe",
});

if (result.stdout) {
  process.stdout.write(result.stdout);
}

if (result.status === 0) {
  console.log("[auto-migrate] Migrations are up to date.");
  process.exit(0);
}

const combinedOutput = `${result.stdout || ""}\n${result.stderr || ""}`;

if (result.stderr) {
  process.stderr.write(result.stderr);
}

const isUnreachableDb =
  /P1001|P1002|P1003|P1008|Can't reach database server|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(
    combinedOutput
  );

if (isUnreachableDb && allowUnreachable) {
  console.warn(
    "[auto-migrate] Database is not reachable right now; skipping during build and will retry on startup."
  );
  process.exit(0);
}

if (isUnreachableDb) {
  console.warn(
    "[auto-migrate] Database is not reachable during startup; starting app so /setup can display diagnostics."
  );
  process.exit(0);
}

console.error(`[auto-migrate] Migration failed with exit code ${result.status ?? 1}.`);
process.exit(result.status ?? 1);
