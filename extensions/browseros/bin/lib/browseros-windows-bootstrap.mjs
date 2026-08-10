import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import process from "node:process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import JSON5 from "json5";
import * as defaultManager from "./browseros-shop-manager.mjs";

const REQUIRED_NODE_VERSION = [22, 16, 0];
const DEEPSEEK_DEFAULT_MODEL_REF = "deepseek/deepseek-v4-flash";
const INSTALL_CHECK_NAMES = new Set([
  "BrowserOS browser executable",
  "BrowserOS browser runtime dependencies",
  "BrowserOS server command",
  "BrowserOS resources directory",
]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function expandHomePath(value, homeDir) {
  const trimmed = value.trim();
  if (trimmed === "~") {
    return homeDir;
  }
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.join(homeDir, trimmed.slice(2));
  }
  return trimmed;
}

function resolveInputPath(value, options = {}) {
  if (!isNonEmptyString(value)) {
    return undefined;
  }
  return path.resolve(
    options.cwd ?? process.cwd(),
    expandHomePath(value, options.homeDir ?? homedir()),
  );
}

export function resolveOpenClawConfigPath(options = {}) {
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? homedir();
  const cwd = options.cwd ?? process.cwd();
  const explicitPath = resolveInputPath(env.OPENCLAW_CONFIG_PATH, { cwd, homeDir });
  if (explicitPath !== undefined) {
    return explicitPath;
  }

  const stateDir =
    resolveInputPath(env.OPENCLAW_STATE_DIR, { cwd, homeDir }) ?? path.join(homeDir, ".openclaw");
  return path.join(stateDir, "openclaw.json");
}

export function assertSupportedNodeVersion(version = process.versions.node) {
  const parts = version.split(".").map((part) => Number.parseInt(part, 10));
  for (let index = 0; index < REQUIRED_NODE_VERSION.length; index += 1) {
    const actual = parts[index] ?? 0;
    const required = REQUIRED_NODE_VERSION[index];
    if (actual > required) {
      return;
    }
    if (actual < required) {
      throw new Error(`Node.js 22.16 or newer is required; found ${version}`);
    }
  }
}

function readOptionValue(args, index, name) {
  const value = args[index + 1];
  if (!isNonEmptyString(value) || value.startsWith("--")) {
    throw new Error(`${name} requires a value`);
  }
  return value;
}

export function parseWindowsBootstrapArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }
    if (arg === "--prepare-only") {
      options.prepareOnly = true;
      continue;
    }
    if (arg === "--no-open") {
      options.noOpen = true;
      continue;
    }
    if (arg === "--skip-deps") {
      options.skipDependencyInstall = true;
      continue;
    }
    if (arg === "--skip-deepseek-setup") {
      options.skipDeepSeekSetup = true;
      continue;
    }

    const namedOptions = {
      "--shop-id": "shopId",
      "--login-url": "loginUrl",
      "--home-url": "homeUrl",
      "--browser-exe": "browserExe",
      "--server-command": "serverCommand",
      "--resources-dir": "resourcesDir",
      "--config": "configPath",
      "--state": "statePath",
    };
    const optionName = namedOptions[arg];
    if (optionName !== undefined) {
      options[optionName] = readOptionValue(args, index, arg);
      index += 1;
      continue;
    }

    const equalsIndex = arg.indexOf("=");
    const equalsName = equalsIndex > 0 ? arg.slice(0, equalsIndex) : undefined;
    const equalsOptionName = equalsName === undefined ? undefined : namedOptions[equalsName];
    if (equalsOptionName !== undefined) {
      const value = arg.slice(equalsIndex + 1);
      if (!isNonEmptyString(value)) {
        throw new Error(`${equalsName} requires a value`);
      }
      options[equalsOptionName] = value;
      continue;
    }

    throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

export function formatWindowsBootstrapHelp() {
  return [
    "Usage: start-browseros.cmd [options]",
    "",
    "Options:",
    "  --shop-id <id>           First controlled shop id. Default: shop-a",
    "  --login-url <url>         Login page opened for a newly created shop.",
    "  --home-url <url>          Shop dashboard or product-list URL.",
    "  --browser-exe <file>      BrowserOS browser executable override.",
    "  --server-command <file>   browseros_server executable override.",
    "  --resources-dir <dir>     BrowserOS resources directory override.",
    "  --config <file>           OpenClaw config path override.",
    "  --state <file>            BrowserOS shop manager state override.",
    "  --prepare-only            Configure and start shops without starting Gateway.",
    "  --no-open                 Do not open the OpenClaw dashboard.",
    "  --skip-deps               Do not install missing workspace dependencies.",
    "  --skip-deepseek-setup     Do not prompt for a missing DeepSeek V4 API key.",
    "  --skip-prerequisites      Do not auto-install Node.js or BrowserOS (CMD only).",
    "  --prerequisites-dry-run   Show prerequisite actions without installing (CMD only).",
    "  -h, --help                Show this help.",
  ].join("\n");
}

export function createSpawnCommandRunner() {
  return (command, args, options = {}) => {
    const capture = options.capture === true;
    const result = spawnSync(command, args, {
      cwd: options.cwd,
      env: options.env,
      encoding: "utf8",
      stdio: capture ? "pipe" : "inherit",
      windowsHide: false,
      ...(options.timeoutMs === undefined ? {} : { timeout: options.timeoutMs }),
    });
    return {
      status: result.status ?? 1,
      stdout: typeof result.stdout === "string" ? result.stdout : "",
      stderr: typeof result.stderr === "string" ? result.stderr : "",
      ...(result.error === undefined ? {} : { error: result.error }),
    };
  };
}

function commandFailure(label, result) {
  const detail =
    result.error instanceof Error
      ? result.error.message
      : result.stderr.trim() || `exit code ${result.status}`;
  return new Error(`${label} failed: ${detail}`);
}

export function resolvePnpmLauncher(runCommand, options = {}) {
  const createLauncher = (commandArgs) =>
    options.platform === "win32"
      ? {
          command: options.env?.ComSpec ?? process.env.ComSpec ?? "cmd.exe",
          prefixArgs: ["/d", "/s", "/c", ...commandArgs],
        }
      : { command: commandArgs[0], prefixArgs: commandArgs.slice(1) };
  const pnpmLauncher = createLauncher(["pnpm"]);
  const commandResult = runCommand(
    pnpmLauncher.command,
    [...pnpmLauncher.prefixArgs, "--version"],
    {
      cwd: options.cwd,
      env: options.env,
      capture: true,
      timeoutMs: 15_000,
    },
  );
  if (commandResult.status === 0 && commandResult.error === undefined) {
    return pnpmLauncher;
  }

  const corepackLauncher = createLauncher(["corepack", "pnpm"]);
  const corepackResult = runCommand(
    corepackLauncher.command,
    [...corepackLauncher.prefixArgs, "--version"],
    {
      cwd: options.cwd,
      env: options.env,
      capture: true,
      timeoutMs: 15_000,
    },
  );
  if (corepackResult.status === 0 && corepackResult.error === undefined) {
    return corepackLauncher;
  }

  throw new Error("pnpm is unavailable. Install pnpm or enable Corepack, then run again");
}

function runPnpm(runCommand, launcher, args, options = {}) {
  return runCommand(launcher.command, [...launcher.prefixArgs, ...args], options);
}

function runPnpmChecked(runCommand, launcher, args, options, label) {
  const result = runPnpm(runCommand, launcher, args, options);
  if (result.status !== 0 || result.error !== undefined) {
    throw commandFailure(label, result);
  }
  return result;
}

function getBrowserOSInstallOverrides(options, env, cwd, homeDir) {
  return {
    browserExe: resolveInputPath(options.browserExe ?? env.BROWSEROS_BROWSER_EXE, { cwd, homeDir }),
    serverCommand: resolveInputPath(options.serverCommand ?? env.BROWSEROS_SERVER_COMMAND, {
      cwd,
      homeDir,
    }),
    resourcesDir: resolveInputPath(options.resourcesDir ?? env.BROWSEROS_RESOURCES_DIR, {
      cwd,
      homeDir,
    }),
  };
}

function getBlockingInstallChecks(report) {
  return (report.checks ?? []).filter(
    (check) => INSTALL_CHECK_NAMES.has(check.name) && check.ok !== true,
  );
}

function readJsonFile(filePath) {
  return JSON5.parse(readFileSync(filePath, "utf8"));
}

function createConsolePrompt() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return undefined;
  }
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  return {
    ask: (question) => readline.question(question),
    close: () => readline.close(),
  };
}

async function promptValue(prompt, question, fallback) {
  if (prompt === undefined) {
    return fallback;
  }
  const answer = (await prompt.ask(question)).trim();
  return answer.length > 0 ? answer : fallback;
}

async function resolveFirstShopInput(options, env, prompt) {
  const configuredShopId = options.shopId ?? env.BROWSEROS_SHOP_ID;
  const configuredLoginUrl = options.loginUrl ?? env.BROWSEROS_LOGIN_URL;
  const configuredHomeUrl = options.homeUrl ?? env.BROWSEROS_HOME_URL;
  const shopId =
    configuredShopId ?? (await promptValue(prompt, "Controlled shop id [shop-a]: ", "shop-a"));
  const loginUrl =
    configuredLoginUrl ?? (await promptValue(prompt, "Shop login URL (optional): ", undefined));
  const homeUrl =
    configuredHomeUrl ??
    (await promptValue(prompt, "Shop home/dashboard URL (optional): ", undefined));
  return {
    shopId,
    ...(isNonEmptyString(loginUrl) ? { loginUrl } : {}),
    ...(isNonEmptyString(homeUrl) ? { homeUrl } : {}),
  };
}

function printDoctorFailures(log, checks) {
  log("[BrowserOS] BrowserOS installation is incomplete:");
  for (const check of checks) {
    log(`  - ${check.name}: ${check.detail ?? "not found"}`);
  }
  log(
    "[BrowserOS] Install BrowserOS or pass explicit --browser-exe, --server-command, and --resources-dir values.",
  );
}

function syncOpenClawConfig(params) {
  const existingConfig = existsSync(params.configPath) ? readJsonFile(params.configPath) : {};
  const pluginConfig = params.manager.createBrowserOSPluginConfig(params.state, {
    statePath: params.statePath,
  });
  const nextConfig = params.manager.createOpenClawConfigPatch(existingConfig, pluginConfig);
  if (isDeepStrictEqual(existingConfig, nextConfig)) {
    return { changed: false };
  }
  mkdirSync(path.dirname(params.configPath), { recursive: true });
  let backupPath;
  if (existsSync(params.configPath)) {
    const timestamp = new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-");
    backupPath = `${params.configPath}.browseros-windows-bootstrap.${timestamp}.bak`;
    copyFileSync(params.configPath, backupPath);
  }
  writeFileSync(params.configPath, `${JSON.stringify(nextConfig, null, 2)}\n`, "utf8");
  return { changed: true, result: { configPath: params.configPath, backupPath } };
}

function getEnabledShops(state) {
  return Object.values(state.shops ?? {}).filter((shop) => shop?.enabled !== false);
}

async function startManagedShops(params) {
  const results = [];
  for (const shop of getEnabledShops(params.state)) {
    params.log(`[BrowserOS] Starting environment ${shop.envId}...`);
    const result =
      params.createdShopId === shop.envId && isNonEmptyString(shop.loginUrl)
        ? await params.manager.openShopLogin(params.statePath, shop.envId)
        : await params.manager.startShopEnvironment(params.statePath, shop.envId);
    results.push({ envId: shop.envId, result });
  }
  return results;
}

function ensureWorkspaceDependencies(params) {
  if (
    params.skipDependencyInstall ||
    existsSync(path.join(params.repoRoot, "node_modules", ".pnpm"))
  ) {
    return false;
  }
  params.log("[BrowserOS] Installing workspace dependencies...");
  let result = runPnpm(params.runCommand, params.launcher, ["install", "--frozen-lockfile"], {
    cwd: params.repoRoot,
    env: params.env,
    timeoutMs: 30 * 60_000,
  });
  if (result.status !== 0 || result.error !== undefined) {
    params.log("[BrowserOS] Dependency installation failed; retrying once...");
    result = runPnpm(params.runCommand, params.launcher, ["install", "--frozen-lockfile"], {
      cwd: params.repoRoot,
      env: params.env,
      timeoutMs: 30 * 60_000,
    });
  }
  if (result.status !== 0 || result.error !== undefined) {
    throw commandFailure("pnpm install", result);
  }
  return true;
}

function ensureOpenClawConfig(params) {
  if (existsSync(params.configPath)) {
    return false;
  }
  params.log("[BrowserOS] OpenClaw is not configured. Starting first-run onboarding...");
  runPnpmChecked(
    params.runCommand,
    params.launcher,
    ["openclaw", "onboard", "--mode", "local", "--auth-choice", "deepseek-api-key"],
    { cwd: params.repoRoot, env: params.env },
    "OpenClaw onboarding",
  );
  if (!existsSync(params.configPath)) {
    throw new Error(`OpenClaw onboarding completed without creating ${params.configPath}`);
  }
  return true;
}

function parseJsonCommandOutput(stdout, label) {
  const trimmed = stdout.trim();
  const candidateOffsets = [0];
  for (let index = 0; index < trimmed.length; index += 1) {
    if (trimmed[index] === "{" && index !== 0) {
      candidateOffsets.push(index);
    }
  }

  for (const offset of candidateOffsets) {
    try {
      const payload = JSON5.parse(trimmed.slice(offset));
      if (payload !== null && typeof payload === "object" && !Array.isArray(payload)) {
        return payload;
      }
    } catch {
      // A source checkout can emit build-hook output before the CLI JSON payload.
    }
  }

  throw new Error(`${label} returned invalid JSON`);
}

function hasDeepSeekAuthProfile(params) {
  const result = runPnpm(
    params.runCommand,
    params.launcher,
    ["openclaw", "models", "auth", "list", "--provider", "deepseek", "--json"],
    { cwd: params.repoRoot, env: params.env, capture: true, timeoutMs: 60_000 },
  );
  if (result.status !== 0 || result.error !== undefined) {
    throw commandFailure("DeepSeek auth profile check", result);
  }
  const payload = parseJsonCommandOutput(result.stdout, "DeepSeek auth profile check");
  if (!Array.isArray(payload.profiles)) {
    throw new Error("DeepSeek auth profile check returned JSON without a profiles array");
  }
  return payload.profiles.some((profile) => profile?.provider === "deepseek");
}

function readConfiguredPrimaryModel(configPath) {
  const config = readJsonFile(configPath);
  const model = config?.agents?.defaults?.model;
  if (isNonEmptyString(model)) {
    return model.trim();
  }
  return isNonEmptyString(model?.primary) ? model.primary.trim() : undefined;
}

function ensureDeepSeekDefaultModel(params) {
  if (readConfiguredPrimaryModel(params.configPath) === DEEPSEEK_DEFAULT_MODEL_REF) {
    return false;
  }
  params.log(`[BrowserOS] Setting the default model to ${DEEPSEEK_DEFAULT_MODEL_REF}...`);
  runPnpmChecked(
    params.runCommand,
    params.launcher,
    ["openclaw", "models", "set", DEEPSEEK_DEFAULT_MODEL_REF],
    { cwd: params.repoRoot, env: params.env },
    "DeepSeek default model setup",
  );
  return true;
}

function ensureDeepSeekAuth(params) {
  if (params.skipDeepSeekSetup) {
    params.log("[BrowserOS] DeepSeek API key setup was skipped.");
    return false;
  }
  if (hasDeepSeekAuthProfile(params)) {
    ensureDeepSeekDefaultModel(params);
    return false;
  }
  params.log("[BrowserOS] DeepSeek V4 is not configured. Enter your API key when prompted.");
  runPnpmChecked(
    params.runCommand,
    params.launcher,
    [
      "openclaw",
      "models",
      "auth",
      "login",
      "--provider",
      "deepseek",
      "--method",
      "api-key",
      "--set-default",
    ],
    { cwd: params.repoRoot, env: params.env },
    "DeepSeek API key setup",
  );
  return true;
}

function startGateway(params) {
  params.log("[BrowserOS] Starting the OpenClaw Gateway service...");
  let result = runPnpm(params.runCommand, params.launcher, ["openclaw", "gateway", "start"], {
    cwd: params.repoRoot,
    env: params.env,
    timeoutMs: 120_000,
  });
  if (result.status !== 0 || result.error !== undefined) {
    params.log("[BrowserOS] Gateway service needs installation or repair...");
    runPnpmChecked(
      params.runCommand,
      params.launcher,
      ["openclaw", "gateway", "install", "--force"],
      { cwd: params.repoRoot, env: params.env, timeoutMs: 120_000 },
      "Gateway service installation",
    );
    result = runPnpmChecked(
      params.runCommand,
      params.launcher,
      ["openclaw", "gateway", "start"],
      { cwd: params.repoRoot, env: params.env, timeoutMs: 120_000 },
      "Gateway service startup",
    );
  }
  return result;
}

export async function runBrowserOSWindowsBootstrap(options = {}) {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32" && options.allowUnsupportedPlatform !== true) {
    throw new Error("This bootstrap currently supports Windows only");
  }
  assertSupportedNodeVersion(options.nodeVersion);

  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(options.repoRoot ?? path.join(moduleDir, "..", "..", "..", ".."));
  const sourceEnv = options.env ?? process.env;
  const homeDir = options.homeDir ?? homedir();
  const log = options.log ?? console.log;
  const runCommand = options.runCommand ?? createSpawnCommandRunner();
  const manager = options.manager ?? defaultManager;
  const configPath =
    resolveInputPath(options.configPath, { cwd: repoRoot, homeDir }) ??
    resolveOpenClawConfigPath({ env: sourceEnv, homeDir, cwd: repoRoot });
  const env = { ...sourceEnv, OPENCLAW_CONFIG_PATH: configPath };
  const statePath =
    resolveInputPath(options.statePath, { cwd: repoRoot, homeDir }) ?? manager.DEFAULT_STATE_PATH;
  const prompt = options.prompt ?? createConsolePrompt();

  try {
    const launcher = resolvePnpmLauncher(runCommand, { platform, cwd: repoRoot, env });
    const installedDependencies = ensureWorkspaceDependencies({
      repoRoot,
      env,
      launcher,
      runCommand,
      log,
      skipDependencyInstall: options.skipDependencyInstall === true,
    });
    const onboarded = ensureOpenClawConfig({
      configPath,
      repoRoot,
      env,
      launcher,
      runCommand,
      log,
    });
    const deepSeekAuthConfigured = ensureDeepSeekAuth({
      configPath,
      repoRoot,
      env,
      launcher,
      runCommand,
      log,
      skipDeepSeekSetup: options.skipDeepSeekSetup === true,
    });

    const installOverrides = getBrowserOSInstallOverrides(options, env, repoRoot, homeDir);
    const doctorReport = manager.doctor(statePath, installOverrides);
    const blockingChecks = getBlockingInstallChecks(doctorReport);
    if (blockingChecks.length > 0) {
      printDoctorFailures(log, blockingChecks);
      throw new Error("BrowserOS installation checks failed");
    }

    let state = manager.loadManagerState(statePath);
    let createdShopId;
    if (getEnabledShops(state).length === 0) {
      const shopInput = await resolveFirstShopInput(options, env, prompt);
      log(`[BrowserOS] Creating controlled shop ${shopInput.shopId}...`);
      const shop = manager.upsertShopEnvironment(state, shopInput.shopId, {
        ...installOverrides,
        ...(shopInput.loginUrl === undefined ? {} : { loginUrl: shopInput.loginUrl }),
        ...(shopInput.homeUrl === undefined ? {} : { homeUrl: shopInput.homeUrl }),
      });
      state = manager.saveManagerState(state, statePath);
      createdShopId = shop.envId;
    }

    const configSync = syncOpenClawConfig({ manager, state, statePath, configPath });
    if (configSync.changed) {
      log(`[BrowserOS] Updated OpenClaw config: ${configPath}`);
    } else {
      log("[BrowserOS] OpenClaw BrowserOS config is already current.");
    }

    const shopResults = await startManagedShops({
      manager,
      state,
      statePath,
      createdShopId,
      log,
    });

    if (options.prepareOnly === true) {
      log("[BrowserOS] Preparation completed. Gateway startup was skipped.");
      return {
        status: "prepared",
        repoRoot,
        configPath,
        statePath,
        installedDependencies,
        onboarded,
        deepSeekAuthConfigured,
        configChanged: configSync.changed,
        shopResults,
      };
    }

    startGateway({ repoRoot, env, launcher, runCommand, log });
    if (options.noOpen !== true) {
      const dashboard = runPnpm(runCommand, launcher, ["openclaw", "dashboard"], {
        cwd: repoRoot,
        env,
        timeoutMs: 60_000,
      });
      if (dashboard.status !== 0 || dashboard.error !== undefined) {
        log("[BrowserOS] Gateway is running, but the dashboard could not be opened automatically.");
      }
    }
    log("[BrowserOS] BrowserOS and OpenClaw are ready.");
    return {
      status: "started",
      repoRoot,
      configPath,
      statePath,
      installedDependencies,
      onboarded,
      deepSeekAuthConfigured,
      configChanged: configSync.changed,
      shopResults,
    };
  } finally {
    prompt?.close?.();
  }
}
