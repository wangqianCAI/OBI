import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertSupportedNodeVersion,
  parseWindowsBootstrapArgs,
  resolveOpenClawConfigPath,
  runBrowserOSWindowsBootstrap,
} from "../../extensions/browseros/bin/lib/browseros-windows-bootstrap.mjs";

function createSuccessfulCommandResult() {
  return { status: 0, stdout: "", stderr: "" };
}

describe("BrowserOS Windows bootstrap", () => {
  it("parses one-click setup options", () => {
    expect(
      parseWindowsBootstrapArgs([
        "--prepare-only",
        "--shop-id=shop-a",
        "--login-url",
        "https://seller.example.test/login",
        "--no-open",
      ]),
    ).toEqual({
      prepareOnly: true,
      shopId: "shop-a",
      loginUrl: "https://seller.example.test/login",
      noOpen: true,
    });
  });

  it("resolves explicit and state-relative OpenClaw config paths", () => {
    const cwd = path.resolve("bootstrap-test", "repo");
    const homeDir = path.resolve("bootstrap-test", "home");
    const stateDir = path.resolve("bootstrap-test", "state");
    expect(
      resolveOpenClawConfigPath({
        env: { OPENCLAW_CONFIG_PATH: "config/custom.json" },
        cwd,
        homeDir,
      }),
    ).toBe(path.resolve(cwd, "config/custom.json"));
    expect(
      resolveOpenClawConfigPath({
        env: { OPENCLAW_STATE_DIR: stateDir },
        cwd,
        homeDir,
      }),
    ).toBe(path.join(stateDir, "openclaw.json"));
  });

  it("rejects unsupported Node versions", () => {
    expect(() => assertSupportedNodeVersion("22.15.9")).toThrow("Node.js 22.16 or newer");
    expect(() => assertSupportedNodeVersion("22.16.0")).not.toThrow();
    expect(() => assertSupportedNodeVersion("24.0.0")).not.toThrow();
  });

  it.runIf(process.platform === "win32")(
    "reports trusted prerequisite sources without installing",
    () => {
      const result = spawnSync(
        "powershell.exe",
        [
          "-NoLogo",
          "-NoProfile",
          "-ExecutionPolicy",
          "Bypass",
          "-File",
          "extensions/browseros/bin/browseros-windows-prerequisites.ps1",
          "--prerequisites-dry-run",
        ],
        { cwd: path.resolve("."), encoding: "utf8", windowsHide: true },
      );

      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain("no downloads or installations will run");
      expect(result.stdout).toContain("https://nodejs.org/dist/latest-v22.x");
      expect(result.stdout).toContain(
        "https://files.browseros.com/download/BrowserOS_installer.exe",
      );
      expect(result.stdout).toContain("Authenticode publisher: Felafax, Inc.");
    },
  );

  it("onboards, creates one shop, patches config, and remains idempotent", async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), "browseros-windows-bootstrap-"));
    const configPath = path.join(rootDir, "state", "openclaw.json");
    const statePath = path.join(rootDir, "manager", "state.json");
    const commands: string[] = [];
    const commandEnvs: Array<Record<string, string | undefined> | undefined> = [];
    const events: string[] = [];
    let state = { shops: {} as Record<string, Record<string, unknown>> };

    const runCommand = (
      command: string,
      args: string[],
      commandOptions: { env?: Record<string, string | undefined> } = {},
    ) => {
      commands.push([command, ...args].join(" "));
      commandEnvs.push(commandOptions.env);
      if (args.includes("onboard")) {
        mkdirSync(path.dirname(configPath), { recursive: true });
        writeFileSync(configPath, "{ gateway: { mode: 'local' } }\n", "utf8");
      }
      return createSuccessfulCommandResult();
    };
    const manager = {
      DEFAULT_STATE_PATH: statePath,
      doctor() {
        return {
          checks: [
            "BrowserOS browser executable",
            "BrowserOS browser runtime dependencies",
            "BrowserOS server command",
            "BrowserOS resources directory",
          ].map((name) => ({ name, ok: true })),
        };
      },
      loadManagerState() {
        return state;
      },
      upsertShopEnvironment(
        current: typeof state,
        envId: string,
        options: Record<string, unknown>,
      ) {
        current.shops[envId] = {
          envId,
          enabled: true,
          loginUrl: options.loginUrl,
        };
        return current.shops[envId];
      },
      saveManagerState(current: typeof state) {
        state = current;
        return state;
      },
      createBrowserOSPluginConfig(current: typeof state) {
        return { environments: current.shops };
      },
      createOpenClawConfigPatch(existing: Record<string, unknown>, pluginConfig: unknown) {
        return {
          ...existing,
          plugins: { entries: { browseros: { enabled: true, config: pluginConfig } } },
        };
      },
      async openShopLogin(_targetStatePath: string, envId: string) {
        events.push(`login:${envId}`);
        return { envId };
      },
      async startShopEnvironment(_targetStatePath: string, envId: string) {
        events.push(`start:${envId}`);
        return { envId };
      },
    };

    const baseOptions = {
      platform: "win32",
      nodeVersion: "22.16.0",
      repoRoot: rootDir,
      configPath,
      statePath,
      skipDependencyInstall: true,
      prepareOnly: true,
      shopId: "shop-a",
      loginUrl: "https://seller.example.test/login",
      env: {},
      runCommand,
      manager,
      log() {},
    };

    try {
      const first = await runBrowserOSWindowsBootstrap(baseOptions);
      const second = await runBrowserOSWindowsBootstrap(baseOptions);

      expect(first).toMatchObject({ status: "prepared", onboarded: true, configChanged: true });
      expect(second).toMatchObject({ status: "prepared", onboarded: false, configChanged: false });
      expect(commands.filter((command) => command.includes("openclaw onboard"))).toHaveLength(1);
      expect(commands[0]).toMatch(/cmd\.exe \/d \/s \/c pnpm --version$/i);
      expect(commandEnvs.every((env) => env?.OPENCLAW_CONFIG_PATH === configPath)).toBe(true);
      expect(events).toEqual(["login:shop-a", "start:shop-a"]);
      expect(JSON.parse(readFileSync(configPath, "utf8"))).toMatchObject({
        gateway: { mode: "local" },
        plugins: { entries: { browseros: { enabled: true } } },
      });
    } finally {
      rmSync(rootDir, { recursive: true, force: true });
    }
  });
});
