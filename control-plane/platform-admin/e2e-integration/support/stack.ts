import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { IT } from "../../playwright.integration.config";

const BACKEND_DIR = path.resolve(__dirname, "../../../tenant-manager");
const JAR = path.join(BACKEND_DIR, "target/tenant-manager-0.1.0-SNAPSHOT.jar");
const PG_PORT = 55434;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitFor(what: string, probe: () => Promise<boolean> | boolean, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (await probe()) return;
    } catch {
      /* 还没起来 */
    }
    await sleep(500);
  }
  throw new Error(`等待超时：${what}`);
}

/** 启动一次性 Postgres 与真实 tenant-manager；返回 teardown。 */
export default async function globalSetup() {
  const container = `tm-it-pg-${randomBytes(4).toString("hex")}`;
  const dbPassword = randomBytes(12).toString("hex");
  let backend: ChildProcess | undefined;

  const teardown = async () => {
    if (backend && !backend.killed) backend.kill("SIGTERM");
    try {
      execFileSync("docker", ["rm", "-f", container], { stdio: "ignore" });
    } catch {
      /* 已不存在 */
    }
  };

  try {
    if (!existsSync(JAR) || process.env.IT_REBUILD === "1") {
      execFileSync("mvn", ["-q", "-DskipTests", "-Djacoco.skip=true", "-Dspotless.check.skip=true", "package"], {
        cwd: BACKEND_DIR,
        stdio: "inherit",
      });
    }

    execFileSync(
      "docker",
      [
        "run", "-d", "--name", container,
        "-e", "POSTGRES_DB=tm", "-e", "POSTGRES_USER=tm", "-e", `POSTGRES_PASSWORD=${dbPassword}`,
        "-p", `${PG_PORT}:5432`, "postgres:17-alpine",
      ],
      { stdio: "ignore" },
    );
    // 初始化阶段 pg_isready 可能先于真正可连接，所以用真实查询确认
    await waitFor(
      "Postgres 可查询",
      () => {
        execFileSync("docker", ["exec", container, "psql", "-U", "tm", "-d", "tm", "-c", "select 1"], { stdio: "ignore" });
        return true;
      },
      60_000,
    );

    const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });

    backend = spawn("java", ["-jar", JAR], {
      env: {
        ...process.env,
        SERVER_PORT: "8082",
        TENANT_MANAGER_DB_URL: `jdbc:postgresql://localhost:${PG_PORT}/tm`,
        TENANT_MANAGER_DB_USER: "tm",
        TENANT_MANAGER_DB_PASSWORD: dbPassword,
        TENANT_MANAGER_ISSUER_URI: IT.tm,
        TENANT_MANAGER_JWK_PRIVATE_PEM: privateKey,
        TENANT_MANAGER_JWK_PUBLIC_PEM: publicKey,
        TENANT_MANAGER_CLIENT_ID: "platform-admin",
        TENANT_MANAGER_CLIENT_SECRET: IT.clientSecret,
        TENANT_MANAGER_ALLOWED_REDIRECT_URIS: `${IT.web}/auth/callback`,
        TENANT_MANAGER_POST_LOGOUT_REDIRECT_URIS: `${IT.web}/`,
        TENANT_MANAGER_BOOTSTRAP_ADMIN_USERNAME: IT.adminUsername,
        TENANT_MANAGER_BOOTSTRAP_ADMIN_EMAIL: "it-admin@example.com",
        TENANT_MANAGER_BOOTSTRAP_ADMIN_PASSWORD: IT.adminPassword,
      },
      stdio: "ignore",
    });
    await waitFor("tenant-manager 健康检查", async () => (await fetch(`${IT.tm}/actuator/health`)).ok, 90_000);
  } catch (e) {
    await teardown();
    throw e;
  }
  return teardown;
}
