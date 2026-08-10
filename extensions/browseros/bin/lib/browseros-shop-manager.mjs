import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, platform } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const managerScriptPath = path.join(pluginRoot, 'bin', 'browseros-shop-manager.mjs');
const defaultOpenClawStateDir =
  typeof process.env.OPENCLAW_STATE_DIR === 'string' &&
  process.env.OPENCLAW_STATE_DIR.trim().length > 0
    ? path.resolve(process.env.OPENCLAW_STATE_DIR.trim())
    : path.join(homedir(), '.openclaw');

export const DEFAULT_MANAGER_DIR = path.join(defaultOpenClawStateDir, 'browseros-shop-manager');
export const DEFAULT_STATE_PATH = path.join(DEFAULT_MANAGER_DIR, 'state.json');
export const DEFAULT_LIVE_CONFIG_PATH = path.join(
  pluginRoot,
  '.artifacts',
  'c2-browseros-isolation',
  'live-config.json',
);

export const DEFAULT_BROWSEROS_ALLOWLIST = [
  'list_pages',
  'get_active_page',
  'new_page',
  'navigate_page',
  'close_page',
  'take_snapshot',
  'take_screenshot',
  'evaluate_script',
  'click',
  'hover',
  'focus',
  'clear',
  'fill',
  'press_key',
  'select_option',
  'scroll',
  'upload_file',
  'download_file',
];

export const DEFAULT_OPENCLAW_TOOL_ALLOW = [
  'browseros',
  'browseros_status',
  'browseros_get_page_context',
  'browseros_type',
  'browseros_upload_file',
  'browseros_list_pages',
  'browseros_get_active_page',
  'browseros_navigate_page',
  'browseros_take_snapshot',
  'browseros_take_screenshot',
  'browseros_click',
  'browseros_fill',
  'browseros_press_key',
];

const DEFAULT_PORTS = {
  cdp: 9102,
  server: 9201,
  extension: 9301,
  oauthCallback: 9401,
};

const BROWSEROS_SERVER_OAUTH_CALLBACK_MARKER = 'var VF = 1455;';
const DEFAULT_STARTUP_TIMEOUT_MS = 65_000;
const DEFAULT_HEALTH_CHECK_INTERVAL_MS = 500;

const STATE_VERSION = 1;
const RESERVED_ENV_IDS = new Set(['browseros', 'default-browser']);
const LOGIN_STATE_STATUSES = new Set([
  'unknown',
  'login-setup-required',
  'login-required',
  'waiting-for-user',
  'ready',
  'expired',
]);

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readJsonFile(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function readJsonFileOrUndefined(filePath) {
  try {
    if (!existsSync(filePath)) {
      return undefined;
    }
    return readJsonFile(filePath);
  } catch {
    return undefined;
  }
}

function normalizeAbsolutePath(filePath) {
  return path.resolve(filePath);
}

function ensureDirectory(dirPath) {
  mkdirSync(dirPath, { recursive: true });
}

function nowIso(now = new Date()) {
  return now.toISOString();
}

function timestampForFile(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

function uniqueStrings(values) {
  return [...new Set(values.filter((value) => typeof value === 'string' && value.length > 0))];
}

function readOptionalString(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function readOptionalHttpUrl(value, fieldName) {
  const text = readOptionalString(value);
  if (text === undefined) {
    return undefined;
  }

  try {
    const url = new URL(text);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new TypeError();
    }
    return url.toString();
  } catch {
    throw new TypeError(`${fieldName} must be an http(s) URL`);
  }
}

function readOptionalPattern(value, fieldName) {
  const text = readOptionalString(value);
  if (text === undefined) {
    return undefined;
  }

  try {
    new RegExp(text);
    return text;
  } catch {
    throw new TypeError(`${fieldName} must be a valid regular expression pattern`);
  }
}

function normalizePlatform(value) {
  const text = readOptionalString(value);
  if (text === undefined) {
    return undefined;
  }

  const normalized = text
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
    .replace(/-{2,}/g, '-');
  return normalized.length === 0 ? undefined : normalized;
}

function readPort(value, fieldName = 'port') {
  const number = typeof value === 'string' ? Number(value) : value;
  if (!Number.isInteger(number) || number < 1 || number > 65535) {
    throw new TypeError(`${fieldName} must be an integer port between 1 and 65535`);
  }
  return number;
}

function maybeReadPort(value, fieldName) {
  return value === undefined ? undefined : readPort(value, fieldName);
}

export function normalizeEnvId(value) {
  const normalized = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
    .replace(/-{2,}/g, '-');

  if (normalized.length === 0) {
    throw new TypeError('envId must contain at least one letter or number');
  }
  return normalized;
}

function assertMutableEnvId(envId) {
  if (RESERVED_ENV_IDS.has(envId)) {
    throw new TypeError(
      `"${envId}" is reserved and cannot be used as a BrowserOS shop environment id`,
    );
  }
}

export function resolveStatePath(value = DEFAULT_STATE_PATH) {
  return normalizeAbsolutePath(value);
}

export function createEmptyState(options = {}) {
  const statePath = resolveStatePath(options.statePath);
  const rootDir = normalizeAbsolutePath(options.rootDir ?? path.dirname(statePath));
  const createdAt = nowIso(options.now ?? new Date());

  return {
    version: STATE_VERSION,
    generatedBy: 'browseros-shop-manager',
    createdAt,
    updatedAt: createdAt,
    rootDir,
    defaults: {
      baseCdpPort: DEFAULT_PORTS.cdp,
      baseServerPort: DEFAULT_PORTS.server,
      baseExtensionPort: DEFAULT_PORTS.extension,
      baseOAuthCallbackPort: DEFAULT_PORTS.oauthCallback,
      startupTimeoutMs: DEFAULT_STARTUP_TIMEOUT_MS,
      healthCheckIntervalMs: DEFAULT_HEALTH_CHECK_INTERVAL_MS,
    },
    detected: {},
    shops: {},
  };
}

function coerceStateShape(value, options = {}) {
  const fallback = createEmptyState(options);
  if (!isRecord(value)) {
    return fallback;
  }

  return {
    ...fallback,
    ...value,
    version: STATE_VERSION,
    rootDir: normalizeAbsolutePath(readOptionalString(value.rootDir) ?? fallback.rootDir),
    defaults: {
      ...fallback.defaults,
      ...(isRecord(value.defaults) ? value.defaults : {}),
    },
    detected: isRecord(value.detected) ? value.detected : {},
    shops: isRecord(value.shops) ? value.shops : {},
  };
}

export function loadManagerState(statePath = DEFAULT_STATE_PATH) {
  const resolvedStatePath = resolveStatePath(statePath);
  const raw = readJsonFileOrUndefined(resolvedStatePath);
  return coerceStateShape(raw, { statePath: resolvedStatePath });
}

export function saveManagerState(state, statePath = DEFAULT_STATE_PATH, options = {}) {
  const resolvedStatePath = resolveStatePath(statePath);
  ensureDirectory(path.dirname(resolvedStatePath));
  const nextState = {
    ...coerceStateShape(state, { statePath: resolvedStatePath }),
    updatedAt: nowIso(options.now ?? new Date()),
  };
  cleanupManagerState(nextState, options);
  writeFileSync(resolvedStatePath, `${JSON.stringify(nextState, null, 2)}\n`, 'utf8');
  return nextState;
}

function findLatestVersionDir(parentDir) {
  if (!existsSync(parentDir)) {
    return undefined;
  }

  const candidates = readdirSync(parentDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => /^\d+(?:\.\d+)+$/.test(entry.name))
    .map((entry) => path.join(parentDir, entry.name))
    .sort((left, right) => right.localeCompare(left, undefined, { numeric: true }));

  return candidates.at(0);
}

function findFirstExisting(paths) {
  return paths.find((candidate) => candidate !== undefined && existsSync(candidate));
}

function firstOutputLine(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text
    .split(/\r?\n/)
    .find((line) => line.trim().length > 0)
    ?.trim();
}

function inspectBrowserRuntime(browserExe) {
  if (browserExe === undefined || !existsSync(browserExe)) {
    return {
      detail: 'browser executable was not found',
      ok: false,
    };
  }

  if (platform() === 'win32' || platform() === 'darwin') {
    return {
      detail: 'runtime dependency probe is skipped on this platform',
      ok: true,
    };
  }

  try {
    const result = spawnSync(browserExe, ['--version'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    });
    if (result.status === 0) {
      return {
        detail: firstOutputLine(result.stdout) ?? browserExe,
        ok: true,
      };
    }
    return {
      detail:
        firstOutputLine(result.stderr) ??
        firstOutputLine(result.stdout) ??
        `browser version probe exited with ${result.status ?? 'unknown status'}`,
      ok: false,
    };
  } catch (error) {
    return {
      detail: error instanceof Error ? error.message : String(error),
      ok: false,
    };
  }
}

function getBundledServerCommand() {
  return path.join(
    pluginRoot,
    'third_party',
    'browseros',
    'apps',
    'agent',
    'node_modules',
    '.bin',
    platform() === 'win32' ? 'browseros-server.exe' : 'browseros-server',
  );
}

function getLinuxAppImageBrowserRoot() {
  return path.join(
    homedir(),
    '.browseros',
    'appimage-extract',
    'squashfs-root',
    'opt',
    'browseros',
  );
}

function getLinuxBrowserExeCandidates() {
  const appImageBrowserRoot = getLinuxAppImageBrowserRoot();
  return [
    process.env.BROWSEROS_BINARY,
    path.join(appImageBrowserRoot, 'browseros'),
    '/Applications/BrowserOS.app/Contents/MacOS/BrowserOS',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ];
}

function getLinuxServerCommandCandidates() {
  const appImageBrowserRoot = getLinuxAppImageBrowserRoot();
  return [
    process.env.BROWSEROS_SERVER_EXE,
    path.join(
      appImageBrowserRoot,
      'BrowserOSServer',
      'default',
      'resources',
      'bin',
      'browseros_server',
    ),
    getBundledServerCommand(),
  ];
}

function getServerCommandHelp(command) {
  try {
    const result = spawnSync(command, ['--help'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    });
    return `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  } catch {
    return '';
  }
}

function supportsServerOption(help, option) {
  return help.trim().length === 0 || help.includes(option);
}

function getServerCommandCapabilities(command, helpOverride) {
  const help = helpOverride ?? getServerCommandHelp(command);
  return {
    cdpPort: supportsServerOption(help, '--cdp-port'),
    serverPort: supportsServerOption(help, '--server-port'),
    extensionPort: supportsServerOption(help, '--extension-port'),
    resourcesDir: supportsServerOption(help, '--resources-dir'),
    executionDir: supportsServerOption(help, '--execution-dir'),
    disableOAuth: help.includes('--disable-oauth'),
    disableOpenClawAutoStart: help.includes('--disable-openclaw-auto-start'),
  };
}

function isManagedServerCommand(command) {
  if (command === undefined || !existsSync(command)) {
    return false;
  }
  const capabilities = getServerCommandCapabilities(command);
  return capabilities.disableOAuth && capabilities.disableOpenClawAutoStart;
}

function findManagedServerCommand(candidates) {
  const existing = candidates.filter(
    (candidate) => candidate !== undefined && existsSync(candidate),
  );
  return existing.find((candidate) => isManagedServerCommand(candidate)) ?? existing.at(0);
}

function getInstalledServerConfigPath() {
  if (process.env.BROWSEROS_SERVER_CONFIG !== undefined) {
    return process.env.BROWSEROS_SERVER_CONFIG;
  }

  if (platform() === 'win32') {
    const localAppData = process.env.LOCALAPPDATA;
    return localAppData === undefined
      ? undefined
      : path.join(localAppData, 'Chromium', 'User Data', '.browseros', 'server_config.json');
  }

  if (platform() === 'darwin') {
    return path.join(
      homedir(),
      'Library',
      'Application Support',
      'Chromium',
      'User Data',
      '.browseros',
      'server_config.json',
    );
  }

  return path.join(
    homedir(),
    '.config',
    'chromium',
    'User Data',
    '.browseros',
    'server_config.json',
  );
}

function findWindowsBrowserExe() {
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData === undefined) {
    return undefined;
  }
  return findFirstExisting([
    path.join(localAppData, 'Chromium', 'Application', 'chrome.exe'),
    path.join(localAppData, 'BrowserOS', 'Application', 'BrowserOS.exe'),
  ]);
}

function findWindowsServerCommand() {
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData === undefined) {
    return undefined;
  }

  const chromiumApplicationDir = path.join(localAppData, 'Chromium', 'Application');
  const versionDir = findLatestVersionDir(chromiumApplicationDir);
  return findManagedServerCommand([
    versionDir === undefined
      ? undefined
      : path.join(
          versionDir,
          'BrowserOSServer',
          'default',
          'resources',
          'bin',
          'browseros_server.exe',
        ),
    getBundledServerCommand(),
  ]);
}

function deriveResourcesDirFromServerCommand(serverCommand) {
  if (serverCommand === undefined) {
    return undefined;
  }

  const binDir = path.dirname(serverCommand);
  const resourcesDir =
    path.basename(binDir).toLowerCase() === 'bin' ? path.dirname(binDir) : undefined;
  return resourcesDir !== undefined && existsSync(resourcesDir) ? resourcesDir : undefined;
}

export function detectBrowserOSInstall(options = {}) {
  const serverConfigPath =
    readOptionalString(options.serverConfigPath) ?? getInstalledServerConfigPath();
  const serverConfig =
    serverConfigPath === undefined ? undefined : readJsonFileOrUndefined(serverConfigPath);
  const configuredResourcesDir =
    isRecord(serverConfig?.directories) && typeof serverConfig.directories.resources === 'string'
      ? serverConfig.directories.resources
      : undefined;

  const browserExe =
    readOptionalString(options.browserExe) ??
    readOptionalString(process.env.BROWSEROS_BROWSER_EXE) ??
    (platform() === 'win32'
      ? findWindowsBrowserExe()
      : findFirstExisting(getLinuxBrowserExeCandidates()));

  const serverCommand =
    readOptionalString(options.serverCommand) ??
    readOptionalString(process.env.BROWSEROS_SERVER_EXE) ??
    (platform() === 'win32'
      ? findWindowsServerCommand()
      : findManagedServerCommand(getLinuxServerCommandCandidates()));

  const resourcesDir =
    readOptionalString(options.resourcesDir) ??
    readOptionalString(configuredResourcesDir) ??
    deriveResourcesDirFromServerCommand(serverCommand);

  return {
    browserExe,
    serverCommand,
    resourcesDir,
    serverConfigPath,
    installedServerConfig: serverConfig,
  };
}

function usedPorts(state) {
  cleanupManagerState(state);
  const used = new Set();
  for (const shop of Object.values(state.shops ?? {})) {
    if (!isRecord(shop?.ports)) {
      continue;
    }
    for (const value of Object.values(shop.ports)) {
      if (Number.isInteger(value)) {
        used.add(value);
      }
    }
  }
  return used;
}

function allocatePorts(state, options = {}) {
  const explicit = {
    cdp: maybeReadPort(options.cdpPort, 'cdpPort'),
    server: maybeReadPort(options.serverPort, 'serverPort'),
    extension: maybeReadPort(options.extensionPort, 'extensionPort'),
    oauthCallback: maybeReadPort(options.oauthCallbackPort, 'oauthCallbackPort'),
  };

  const defaults = isRecord(state.defaults) ? state.defaults : {};
  const base = {
    cdp: readPort(defaults.baseCdpPort ?? DEFAULT_PORTS.cdp, 'baseCdpPort'),
    server: readPort(defaults.baseServerPort ?? DEFAULT_PORTS.server, 'baseServerPort'),
    extension: readPort(defaults.baseExtensionPort ?? DEFAULT_PORTS.extension, 'baseExtensionPort'),
    oauthCallback: readPort(
      defaults.baseOAuthCallbackPort ?? DEFAULT_PORTS.oauthCallback,
      'baseOAuthCallbackPort',
    ),
  };

  if (
    explicit.cdp !== undefined ||
    explicit.server !== undefined ||
    explicit.extension !== undefined ||
    explicit.oauthCallback !== undefined
  ) {
    const candidate = {
      cdp: explicit.cdp ?? base.cdp,
      server: explicit.server ?? base.server,
      extension: explicit.extension ?? base.extension,
    };
    return {
      ...candidate,
      oauthCallback: explicit.oauthCallback ?? deriveOAuthCallbackPort(candidate),
    };
  }

  const taken = usedPorts(state);
  for (let offset = 0; offset < 500; offset += 1) {
    const candidate = {
      cdp: base.cdp + offset,
      server: base.server + offset,
      extension: base.extension + offset,
      oauthCallback: base.oauthCallback + offset,
    };
    if (
      !taken.has(candidate.cdp) &&
      !taken.has(candidate.server) &&
      !taken.has(candidate.extension) &&
      !taken.has(candidate.oauthCallback)
    ) {
      return candidate;
    }
  }

  throw new Error('Could not allocate a free BrowserOS port set from manager state');
}

function deriveOAuthCallbackPort(ports) {
  const serverPort = readPort(ports.server, 'serverPort');
  const offset = serverPort - DEFAULT_PORTS.server;
  const candidate = DEFAULT_PORTS.oauthCallback + offset;
  if (Number.isInteger(candidate) && candidate >= 1024 && candidate <= 9999) {
    return candidate;
  }
  return DEFAULT_PORTS.oauthCallback;
}

function normalizeShopPorts(ports) {
  const normalized = {
    cdp: readPort(ports.cdp, 'cdpPort'),
    server: readPort(ports.server, 'serverPort'),
    extension: readPort(ports.extension, 'extensionPort'),
  };
  const oauthCallback = maybeReadPort(ports.oauthCallback, 'oauthCallbackPort');
  const derivedOAuthCallback = deriveOAuthCallbackPort(normalized);
  return {
    ...normalized,
    oauthCallback:
      oauthCallback === DEFAULT_PORTS.oauthCallback && normalized.server !== DEFAULT_PORTS.server
        ? derivedOAuthCallback
        : (oauthCallback ?? derivedOAuthCallback),
  };
}

function startupTimeoutMs(defaults) {
  const value = Number(defaults?.startupTimeoutMs);
  return Number.isFinite(value) && value > 0
    ? Math.max(value, DEFAULT_STARTUP_TIMEOUT_MS)
    : DEFAULT_STARTUP_TIMEOUT_MS;
}

function healthCheckIntervalMs(defaults) {
  const value = Number(defaults?.healthCheckIntervalMs);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_HEALTH_CHECK_INTERVAL_MS;
}

function getShopPaths(state, envId) {
  const shopRoot = path.join(state.rootDir, 'shops', envId);
  return {
    shopRoot,
    profileDir: path.join(shopRoot, 'profile'),
    downloadsDir: path.join(shopRoot, 'downloads'),
    uploadsDir: path.join(shopRoot, 'uploads'),
    executionDir: path.join(shopRoot, 'execution'),
    logsDir: path.join(state.rootDir, 'logs'),
    serverConfigPath: path.join(shopRoot, 'server_config.json'),
  };
}

function createLoginState(status = 'unknown', options = {}) {
  if (!LOGIN_STATE_STATUSES.has(status)) {
    throw new TypeError(`login status must be one of: ${[...LOGIN_STATE_STATUSES].join(', ')}`);
  }

  const at = nowIso(options.now ?? new Date());
  return {
    ...(isRecord(options.previous) ? options.previous : {}),
    status,
    updatedAt: at,
    ...(status === 'ready' ? { lastVerifiedAt: at } : {}),
    ...(readOptionalString(options.note) === undefined
      ? {}
      : { note: readOptionalString(options.note) }),
  };
}

export function ensureShopDirectories(shop) {
  for (const dirPath of [
    shop.paths.profileDir,
    shop.paths.downloadsDir,
    shop.paths.uploadsDir,
    shop.paths.executionDir,
    shop.paths.logsDir,
  ]) {
    ensureDirectory(dirPath);
  }
}

export function upsertShopEnvironment(state, envIdInput, options = {}) {
  const envId = normalizeEnvId(envIdInput);
  assertMutableEnvId(envId);
  cleanupManagerState(state);
  const existing = isRecord(state.shops?.[envId]) ? state.shops[envId] : undefined;
  const detected = detectBrowserOSInstall(options);
  const createdAt = existing?.createdAt ?? nowIso(options.now ?? new Date());
  const ports = normalizeShopPorts(existing?.ports ?? allocatePorts(state, options));
  const paths = existing?.paths ?? getShopPaths(state, envId);
  const resourcesDir =
    readOptionalString(options.resourcesDir) ??
    readOptionalString(existing?.paths?.resourcesDir) ??
    detected.resourcesDir;
  const explicitServerCommand = readOptionalString(options.serverCommand);
  const existingServerCommand = readOptionalString(existing?.commands?.serverCommand);
  const detectedServerCommand = detected.serverCommand;
  const serverCommand =
    explicitServerCommand ??
    (existingServerCommand !== undefined &&
    (isManagedServerCommand(existingServerCommand) ||
      !isManagedServerCommand(detectedServerCommand))
      ? existingServerCommand
      : detectedServerCommand);
  const loginUrl =
    readOptionalHttpUrl(options.loginUrl, 'loginUrl') ??
    readOptionalHttpUrl(existing?.loginUrl, 'loginUrl');
  const homeUrl =
    readOptionalHttpUrl(options.homeUrl, 'homeUrl') ??
    readOptionalHttpUrl(existing?.homeUrl, 'homeUrl');
  const loggedInUrlPattern =
    readOptionalPattern(options.loggedInUrlPattern, 'loggedInUrlPattern') ??
    readOptionalPattern(existing?.loggedInUrlPattern, 'loggedInUrlPattern');
  const loggedInTitlePattern =
    readOptionalPattern(options.loggedInTitlePattern, 'loggedInTitlePattern') ??
    readOptionalPattern(existing?.loggedInTitlePattern, 'loggedInTitlePattern');
  const loggedInSelector =
    readOptionalString(options.loggedInSelector) ?? readOptionalString(existing?.loggedInSelector);

  const shop = {
    ...existing,
    envId,
    enabled: options.enabled ?? existing?.enabled ?? true,
    name: envId,
    proxy: readOptionalString(options.proxy) ?? existing?.proxy,
    ...(loginUrl === undefined ? {} : { loginUrl }),
    ...(homeUrl === undefined ? {} : { homeUrl }),
    ...(loggedInUrlPattern === undefined ? {} : { loggedInUrlPattern }),
    ...(loggedInTitlePattern === undefined ? {} : { loggedInTitlePattern }),
    ...(loggedInSelector === undefined ? {} : { loggedInSelector }),
    loginState: isRecord(existing?.loginState)
      ? existing.loginState
      : createLoginState('unknown', { now: options.now }),
    createdAt,
    updatedAt: nowIso(options.now ?? new Date()),
    ports,
    paths: {
      ...paths,
      resourcesDir,
    },
    commands: {
      browserExe:
        readOptionalString(options.browserExe) ??
        readOptionalString(existing?.commands?.browserExe) ??
        detected.browserExe,
      serverCommand: serverCommand,
    },
    metadata: {
      ...(isRecord(existing?.metadata) ? existing.metadata : {}),
      managedBy: 'browseros-shop-manager',
    },
  };

  ensureShopDirectories(shop);
  state.detected = {
    ...state.detected,
    ...(detected.browserExe === undefined ? {} : { browserExe: detected.browserExe }),
    ...(detected.serverCommand === undefined ? {} : { serverCommand: detected.serverCommand }),
    ...(detected.resourcesDir === undefined ? {} : { resourcesDir: detected.resourcesDir }),
    ...(detected.serverConfigPath === undefined
      ? {}
      : { serverConfigPath: detected.serverConfigPath }),
  };
  state.shops = {
    ...(state.shops ?? {}),
    [envId]: shop,
  };
  return shop;
}

export function createBrowserLaunch(shop, options = {}) {
  const browserExe = readOptionalString(shop.commands?.browserExe);
  if (browserExe === undefined) {
    throw new Error(`BrowserOS browser executable is not configured for ${shop.envId}`);
  }

  const args = [
    '--no-first-run',
    '--no-default-browser-check',
    '--show-component-extension-options',
    '--disable-browseros-server',
    '--disable-browseros-extensions',
    '--browseros-dock-icon=openclaw',
    '--enable-logging=stderr',
    ...(options.headless ? ['--headless=new'] : []),
    `--remote-debugging-port=${shop.ports.cdp}`,
    `--user-data-dir=${shop.paths.profileDir}`,
    ...(shop.proxy === undefined ? [] : [`--proxy-server=${shop.proxy}`]),
    readOptionalHttpUrl(options.openUrl, 'openUrl') ?? 'about:blank',
  ];

  return {
    command: browserExe,
    args,
    cwd: path.dirname(browserExe),
  };
}

function writeShopServerConfig(shop) {
  const config = {
    directories: {
      execution: shop.paths.executionDir,
      resources: shop.paths.resourcesDir,
    },
    flags: {
      allow_remote_in_mcp: false,
      disable_oauth: true,
      oauth_enabled: false,
      openclaw_auto_start_enabled: false,
    },
    ports: {
      cdp: shop.ports.cdp,
      extension: shop.ports.extension,
      oauthCallback: shop.ports.oauthCallback,
      server: shop.ports.server,
    },
  };
  writeFileSync(shop.paths.serverConfigPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  return shop.paths.serverConfigPath;
}

export function createServerLaunch(shop, options = {}) {
  const serverCommand = readOptionalString(shop.commands?.serverCommand);
  if (serverCommand === undefined) {
    throw new Error(`BrowserOS server command is not configured for ${shop.envId}`);
  }
  if (readOptionalString(shop.paths.resourcesDir) === undefined) {
    throw new Error(`BrowserOS resourcesDir is not configured for ${shop.envId}`);
  }

  const isolatedServerCommand = prepareIsolatedServerCommand(shop, serverCommand);
  const configPath = writeShopServerConfig(shop);
  const capabilities = getServerCommandCapabilities(isolatedServerCommand, options.serverHelp);
  const args = [
    `--config=${configPath}`,
    ...(capabilities.cdpPort ? [`--cdp-port=${shop.ports.cdp}`] : []),
    ...(capabilities.serverPort ? [`--server-port=${shop.ports.server}`] : []),
    ...(capabilities.extensionPort ? [`--extension-port=${shop.ports.extension}`] : []),
    ...(capabilities.resourcesDir ? [`--resources-dir=${shop.paths.resourcesDir}`] : []),
    ...(capabilities.executionDir ? [`--execution-dir=${shop.paths.executionDir}`] : []),
    ...(capabilities.disableOAuth ? ['--disable-oauth'] : []),
    ...(capabilities.disableOpenClawAutoStart ? ['--disable-openclaw-auto-start'] : []),
  ];

  return {
    command: isolatedServerCommand,
    args,
    cwd: shop.paths.executionDir,
    env: {
      BROWSEROS_CDP_PORT: String(shop.ports.cdp),
      BROWSEROS_OAUTH_CALLBACK_PORT: String(shop.ports.oauthCallback),
      BROWSEROS_DISABLE_OAUTH: 'true',
      BROWSEROS_DISABLE_OPENCLAW_AUTO_START: 'true',
      BROWSEROS_SERVER_PORT: String(shop.ports.server),
      BROWSEROS_EXTENSION_PORT: String(shop.ports.extension),
      VITE_BROWSEROS_SERVER_PORT: String(shop.ports.server),
    },
  };
}

function normalizeComparablePath(value) {
  return path.resolve(String(value)).toLowerCase();
}

function getShopInstanceKeys(shop) {
  const keys = [];
  if (isRecord(shop?.ports)) {
    try {
      const ports = normalizeShopPorts(shop.ports);
      keys.push(`ports:${ports.cdp}:${ports.server}:${ports.extension}:${ports.oauthCallback}`);
    } catch {
      // Corrupt legacy records are still removable by explicit envId.
    }
  }

  const shopRoot = readOptionalString(shop?.paths?.shopRoot);
  if (shopRoot !== undefined) {
    keys.push(`shopRoot:${normalizeComparablePath(shopRoot)}`);
  }

  const profileDir = readOptionalString(shop?.paths?.profileDir);
  if (profileDir !== undefined) {
    keys.push(`profileDir:${normalizeComparablePath(profileDir)}`);
  }

  return keys;
}

function scoreCanonicalShop(envId, shop) {
  let score = 0;
  if (RESERVED_ENV_IDS.has(envId)) {
    score -= 10_000;
  }
  if (!/^shop[._-]/u.test(envId)) {
    score += 100;
  }
  if (readOptionalString(shop?.loginUrl) !== undefined || readOptionalString(shop?.homeUrl) !== undefined) {
    score += 50;
  }
  if (envId.includes('-')) {
    score += 10;
  }
  if (readOptionalString(shop?.name) === envId) {
    score += 2;
  }
  return score - envId.length / 100;
}

function chooseCanonicalShop(entries) {
  return [...entries].sort(
    (left, right) =>
      scoreCanonicalShop(right.envId, right.shop) - scoreCanonicalShop(left.envId, left.shop) ||
      left.envId.localeCompare(right.envId),
  )[0];
}

export function cleanupManagerState(state, options = {}) {
  if (!isRecord(state.shops)) {
    state.shops = {};
    return {
      removedEnvIds: [],
      removedShops: [],
    };
  }

  const removeEnvIds = new Set();
  const entries = [];
  for (const [stateEnvId, shop] of Object.entries(state.shops)) {
    if (!isRecord(shop)) {
      continue;
    }
    try {
      entries.push({
        stateEnvId,
        envId: normalizeEnvId(shop.envId ?? stateEnvId),
        shop,
      });
    } catch {
      removeEnvIds.add(stateEnvId);
    }
  }
  const keyToEntries = new Map();
  for (const entry of entries) {
    for (const key of getShopInstanceKeys(entry.shop)) {
      const group = keyToEntries.get(key) ?? [];
      group.push(entry);
      keyToEntries.set(key, group);
    }
  }

  for (const envId of Object.keys(state.shops)) {
    let normalizedEnvId;
    try {
      normalizedEnvId = normalizeEnvId(envId);
    } catch {
      removeEnvIds.add(envId);
      continue;
    }

    if (RESERVED_ENV_IDS.has(normalizedEnvId)) {
      removeEnvIds.add(envId);
    }
  }

  for (const group of keyToEntries.values()) {
    const unique = new Map(group.map((entry) => [entry.envId, entry]));
    if (unique.size <= 1) {
      continue;
    }
    const canonical = chooseCanonicalShop(unique.values());
    for (const entry of group) {
      if (entry.envId !== canonical.envId) {
        removeEnvIds.add(entry.stateEnvId);
      }
    }
  }

  const removedShops = [];
  for (const envId of removeEnvIds) {
    const shop = state.shops[envId];
    if (shop !== undefined) {
      removedShops.push(shop);
    }
    delete state.shops[envId];
  }

  if (removedShops.length > 0) {
    state.updatedAt = nowIso(options.now ?? new Date());
  }

  return {
    removedEnvIds: [...removeEnvIds],
    removedShops,
  };
}

function getShopAliasesByInstance(state, targetEnvId, targetShop) {
  const targetKeys = new Set(getShopInstanceKeys(targetShop));
  const aliases = [];

  for (const [envId, shop] of Object.entries(state.shops ?? {})) {
    if (!isRecord(shop)) {
      continue;
    }
    const shopKeys = getShopInstanceKeys(shop);
    if (
      envId === targetEnvId ||
      envId === targetShop.envId ||
      shopKeys.some((key) => targetKeys.has(key))
    ) {
      aliases.push({ envId, shop });
    }
  }

  return aliases;
}

function stopShopRecord(shop) {
  const killed = {
    server: killPid(shop.pid?.server),
    browser: killPid(shop.pid?.browser),
  };

  shop.pid = {};
  shop.lastStoppedAt = nowIso();
  shop.updatedAt = nowIso();

  return killed;
}

function prepareIsolatedServerCommand(shop, serverCommand) {
  const oauthCallbackPort = maybeReadPort(shop.ports?.oauthCallback, 'oauthCallbackPort');
  if (oauthCallbackPort === undefined || !/^\d{4}$/.test(String(oauthCallbackPort))) {
    return serverCommand;
  }

  let source;
  try {
    source = readFileSync(serverCommand);
  } catch {
    return serverCommand;
  }

  const marker = Buffer.from(BROWSEROS_SERVER_OAUTH_CALLBACK_MARKER);
  const markerIndex = source.indexOf(marker);
  if (markerIndex < 0) {
    return serverCommand;
  }

  const sourceStat = statSync(serverCommand);
  const sourceId = `${sourceStat.size}-${Math.trunc(sourceStat.mtimeMs)}`;
  const extension = path.extname(serverCommand);
  const targetDir = path.join(shop.paths.shopRoot, 'bin');
  const targetPath = path.join(
    targetDir,
    `browseros_server-oauth-${oauthCallbackPort}-${sourceId}${extension}`,
  );
  if (existsSync(targetPath)) {
    return targetPath;
  }

  ensureDirectory(targetDir);
  const patched = Buffer.from(source);
  Buffer.from(`var VF = ${oauthCallbackPort};`).copy(patched, markerIndex);
  const tempPath = `${targetPath}.${process.pid}.tmp`;
  writeFileSync(tempPath, patched);
  try {
    chmodSync(tempPath, sourceStat.mode);
  } catch {
    // Windows does not require executable mode bits.
  }
  try {
    renameSync(tempPath, targetPath);
  } catch (error) {
    if (!existsSync(targetPath)) {
      throw error;
    }
  }
  return targetPath;
}

function spawnDetached(command, args, options = {}) {
  ensureDirectory(path.dirname(options.stdoutPath));
  ensureDirectory(path.dirname(options.stderrPath));
  const stdout = openSync(options.stdoutPath, 'a');
  const stderr = openSync(options.stderrPath, 'a');

  try {
    const child = spawn(command, args, {
      cwd: options.cwd,
      detached: true,
      env: {
        ...process.env,
        ...(options.env ?? {}),
      },
      stdio: ['ignore', stdout, stderr],
      windowsHide: options.windowsHide ?? true,
    });
    child.unref();
    return child.pid;
  } finally {
    closeSync(stdout);
    closeSync(stderr);
  }
}

function getBrowserLogPaths(shop) {
  return {
    stdoutPath: path.join(shop.paths.logsDir, `${shop.envId}-browser-stdout.log`),
    stderrPath: path.join(shop.paths.logsDir, `${shop.envId}-browser-stderr.log`),
  };
}

function getServerLogPaths(shop) {
  return {
    stdoutPath: path.join(shop.paths.logsDir, `${shop.envId}-server-stdout.log`),
    stderrPath: path.join(shop.paths.logsDir, `${shop.envId}-server-stderr.log`),
  };
}

async function fetchOk(url, timeoutMs = 1000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    return {
      ok: response.ok,
      status: response.status,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 2000);

  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      signal: controller.signal,
    });
    const text = await response.text();
    let json;
    try {
      json = text.length === 0 ? undefined : JSON.parse(text);
    } catch {
      json = undefined;
    }
    return {
      ok: response.ok,
      status: response.status,
      ...(json === undefined ? {} : { json }),
      ...(text.length === 0 ? {} : { text }),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function openCdpPage(shop, url, options = {}) {
  const encodedUrl = encodeURIComponent(readOptionalHttpUrl(url, 'url'));
  const endpoint = `http://127.0.0.1:${shop.ports.cdp}/json/new?${encodedUrl}`;
  const putResult = await fetchJson(endpoint, {
    method: 'PUT',
    timeoutMs: options.timeoutMs,
  });
  if (putResult.ok) {
    return putResult;
  }

  const getResult = await fetchJson(endpoint, {
    method: 'GET',
    timeoutMs: options.timeoutMs,
  });
  return getResult.ok ? getResult : putResult;
}

async function listCdpPages(shop, options = {}) {
  const result = await fetchJson(`http://127.0.0.1:${shop.ports.cdp}/json/list`, {
    timeoutMs: options.timeoutMs,
  });
  return {
    ...result,
    pages: Array.isArray(result.json) ? result.json : [],
  };
}

export async function probeShopRuntime(shop, options = {}) {
  const timeoutMs = options.timeoutMs ?? 1000;
  const cdpUrl = `http://127.0.0.1:${shop.ports.cdp}/json/version`;
  const healthUrl = `http://127.0.0.1:${shop.ports.server}/health`;

  return {
    envId: shop.envId,
    cdpUrl,
    healthUrl,
    mcpUrl: `http://127.0.0.1:${shop.ports.server}/mcp`,
    cdp: await fetchOk(cdpUrl, timeoutMs),
    health: await fetchOk(healthUrl, timeoutMs),
    browserPid: shop.pid?.browser,
    serverPid: shop.pid?.server,
  };
}

async function waitForProbe(fn, options = {}) {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const intervalMs = options.intervalMs ?? 500;
  const deadline = Date.now() + timeoutMs;
  let lastResult = { ok: false, error: 'not probed' };

  while (Date.now() <= deadline) {
    lastResult = await fn();
    if (lastResult.ok) {
      return lastResult;
    }
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(intervalMs, remaining)));
  }

  return lastResult;
}

function getShopOrThrow(state, envIdInput) {
  const envId = normalizeEnvId(envIdInput);
  const shop =
    state.shops?.[envId] ??
    Object.values(state.shops ?? {}).find((candidate) => candidate?.envId === envId);
  if (!isRecord(shop)) {
    throw new Error(`Unknown BrowserOS shop environment "${envId}"`);
  }
  return shop;
}

export async function startShopEnvironment(statePath, envIdInput, options = {}) {
  let state = loadManagerState(statePath);
  const shop = getShopOrThrow(state, envIdInput);
  shop.ports = normalizeShopPorts(shop.ports);
  ensureShopDirectories(shop);

  const timeoutMs = options.timeoutMs ?? startupTimeoutMs(state.defaults);
  const intervalMs = options.intervalMs ?? healthCheckIntervalMs(state.defaults);
  let runtime = await probeShopRuntime(shop);

  if (runtime.health.ok) {
    shop.lastHealth = runtime;
    shop.updatedAt = nowIso();
    state.shops[shop.envId] = shop;
    saveManagerState(state, statePath);
    return {
      reused: true,
      startedBrowser: false,
      startedServer: false,
      shop,
      runtime,
    };
  }

  let startedBrowser = false;
  let startedServer = false;

  if (!runtime.cdp.ok) {
    const launch = createBrowserLaunch(shop, options);
    const pid = spawnDetached(launch.command, launch.args, {
      ...getBrowserLogPaths(shop),
      cwd: launch.cwd,
      windowsHide: false,
    });
    shop.pid = {
      ...(shop.pid ?? {}),
      ...(pid === undefined ? {} : { browser: pid }),
    };
    shop.lastBrowserStartCommand = launch;
    startedBrowser = true;

    const cdpResult = await waitForProbe(
      () => fetchOk(`http://127.0.0.1:${shop.ports.cdp}/json/version`, 1000),
      { timeoutMs, intervalMs },
    );
    if (!cdpResult.ok) {
      shop.lastError = {
        stage: 'cdp',
        result: cdpResult,
        at: nowIso(),
      };
      state.shops[shop.envId] = shop;
      saveManagerState(state, statePath);
      throw new Error(
        `BrowserOS CDP did not become ready for ${shop.envId}: ${cdpResult.error ?? 'unknown error'}`,
      );
    }
  }

  runtime = await probeShopRuntime(shop);
  if (!runtime.health.ok) {
    const launch = createServerLaunch(shop);
    const pid = spawnDetached(launch.command, launch.args, {
      ...getServerLogPaths(shop),
      cwd: launch.cwd,
      env: launch.env,
    });
    shop.pid = {
      ...(shop.pid ?? {}),
      ...(pid === undefined ? {} : { server: pid }),
    };
    shop.lastServerStartCommand = launch;
    startedServer = true;

    const healthResult = await waitForProbe(
      () => fetchOk(`http://127.0.0.1:${shop.ports.server}/health`, 1000),
      { timeoutMs, intervalMs },
    );
    if (!healthResult.ok) {
      shop.lastError = {
        stage: 'health',
        result: healthResult,
        at: nowIso(),
      };
      state.shops[shop.envId] = shop;
      saveManagerState(state, statePath);
      throw new Error(
        `BrowserOS server did not become healthy for ${shop.envId}: ${
          healthResult.error ?? 'unknown error'
        }`,
      );
    }
  }

  runtime = await probeShopRuntime(shop);
  shop.lastStartedAt = nowIso();
  shop.lastHealth = runtime;
  shop.updatedAt = nowIso();
  state.shops[shop.envId] = shop;
  state = saveManagerState(state, statePath);

  return {
    reused: false,
    startedBrowser,
    startedServer,
    shop: state.shops[shop.envId],
    runtime,
  };
}

function getLoginTarget(shop, options = {}) {
  return (
    readOptionalHttpUrl(options.url, 'url') ??
    readOptionalHttpUrl(shop.loginUrl, 'loginUrl') ??
    readOptionalHttpUrl(shop.homeUrl, 'homeUrl')
  );
}

export async function openShopLogin(statePath, envIdInput, options = {}) {
  let state = loadManagerState(statePath);
  let shop = getShopOrThrow(state, envIdInput);
  const targetUrl = getLoginTarget(shop, options);

  if (targetUrl === undefined) {
    shop.loginState = createLoginState('login-setup-required', {
      previous: shop.loginState,
      note: 'Configure loginUrl or homeUrl before opening the login flow.',
      now: options.now,
    });
    shop.updatedAt = nowIso(options.now ?? new Date());
    state.shops[shop.envId] = shop;
    state = saveManagerState(state, statePath, { now: options.now });
    return {
      ok: false,
      action: 'configure-login-url',
      shop: state.shops[shop.envId],
      loginState: state.shops[shop.envId].loginState,
    };
  }

  const startResult = await startShopEnvironment(statePath, shop.envId, {
    headless: options.headless,
    openUrl: targetUrl,
  });
  state = loadManagerState(statePath);
  shop = getShopOrThrow(state, envIdInput);
  const navigation =
    startResult.reused === true ? await openCdpPage(shop, targetUrl, options) : undefined;

  shop.loginState = createLoginState('waiting-for-user', {
    previous: shop.loginState,
    note: 'Complete login in the opened BrowserOS window, then mark this shop ready.',
    now: options.now,
  });
  shop.loginState.loginUrl = targetUrl;
  shop.loginState.requestedAt = shop.loginState.updatedAt;
  shop.updatedAt = nowIso(options.now ?? new Date());
  state.shops[shop.envId] = shop;
  state = saveManagerState(state, statePath, { now: options.now });

  return {
    ok: true,
    action: 'waiting-for-user-login',
    targetUrl,
    start: {
      reused: startResult.reused,
      startedBrowser: startResult.startedBrowser,
      startedServer: startResult.startedServer,
      runtime: startResult.runtime,
    },
    ...(navigation === undefined ? {} : { navigation }),
    shop: state.shops[shop.envId],
    loginState: state.shops[shop.envId].loginState,
  };
}

export function updateShopLoginState(statePath, envIdInput, status, options = {}) {
  let state = loadManagerState(statePath);
  const shop = getShopOrThrow(state, envIdInput);
  shop.loginState = createLoginState(status, {
    previous: shop.loginState,
    note: options.note,
    now: options.now,
  });
  shop.updatedAt = nowIso(options.now ?? new Date());
  state.shops[shop.envId] = shop;
  state = saveManagerState(state, statePath, { now: options.now });
  return {
    shop: state.shops[shop.envId],
    loginState: state.shops[shop.envId].loginState,
  };
}

export async function getShopLoginStatus(statePath = DEFAULT_STATE_PATH, envIdInput, options = {}) {
  const state = saveManagerState(loadManagerState(statePath), statePath, { now: options.now });
  const shops =
    envIdInput === undefined
      ? Object.values(state.shops ?? {})
      : [getShopOrThrow(state, envIdInput)];
  const statuses = [];

  for (const shop of shops) {
    const loginState = isRecord(shop.loginState)
      ? shop.loginState
      : createLoginState('unknown', { now: options.now });
    const hasLoginTarget =
      readOptionalString(shop.loginUrl) !== undefined ||
      readOptionalString(shop.homeUrl) !== undefined;
    const requiredAction =
      !hasLoginTarget && loginState.status !== 'ready'
        ? 'configure-login-url'
        : loginState.status === 'ready'
          ? 'none'
          : loginState.status === 'waiting-for-user'
            ? 'complete-user-login'
            : 'open-login';
    const pages =
      options.probePages === true && shop.lastHealth?.cdp?.ok
        ? await listCdpPages(shop, options)
        : undefined;
    statuses.push({
      envId: shop.envId,
      loginUrl: shop.loginUrl,
      homeUrl: shop.homeUrl,
      loginState,
      requiredAction,
      ...(pages === undefined ? {} : { pages }),
    });
  }

  return {
    statePath: resolveStatePath(statePath),
    shopCount: statuses.length,
    shops: statuses,
  };
}

function killPid(pid) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }

  if (platform() === 'win32') {
    const result = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    return result.status === 0;
  }

  try {
    process.kill(-pid, 'SIGTERM');
    return true;
  } catch {
    try {
      process.kill(pid, 'SIGTERM');
      return true;
    } catch {
      return false;
    }
  }
}

export async function stopShopEnvironment(statePath, envIdInput) {
  const state = loadManagerState(statePath);
  const shop = getShopOrThrow(state, envIdInput);
  const killed = {
    server: killPid(shop.pid?.server),
    browser: killPid(shop.pid?.browser),
  };

  shop.pid = {};
  shop.lastStoppedAt = nowIso();
  shop.updatedAt = nowIso();
  state.shops[shop.envId] = shop;
  saveManagerState(state, statePath);

  return {
    shop,
    killed,
  };
}

function assertManagedShopRoot(state, shop) {
  const shopsRoot = path.resolve(state.rootDir, 'shops');
  const shopRoot = path.resolve(shop.paths?.shopRoot ?? path.join(shopsRoot, shop.envId));
  const relativePath = path.relative(shopsRoot, shopRoot);

  if (relativePath.length === 0 || relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    throw new Error(`Refusing to delete unmanaged BrowserOS shop path: ${shopRoot}`);
  }

  return shopRoot;
}

export async function removeShopEnvironment(statePath, envIdInput, options = {}) {
  let state = loadManagerState(statePath);
  const envId = normalizeEnvId(envIdInput);
  const shop = getShopOrThrow(state, envIdInput);
  const aliases = getShopAliasesByInstance(state, envId, shop);
  const removedEnvIds = [];
  const deletedPaths = [];
  const killed = {};

  for (const alias of aliases) {
    killed[alias.envId] = stopShopRecord(alias.shop);
    removedEnvIds.push(alias.envId);
    delete state.shops[alias.envId];
  }

  for (const alias of aliases) {
    const deletedPath = assertManagedShopRoot(state, alias.shop);
    rmSync(deletedPath, { recursive: true, force: true });
    if (!deletedPaths.includes(deletedPath)) {
      deletedPaths.push(deletedPath);
    }
  }

  state = saveManagerState(state, statePath, { now: options.now });

  return {
    statePath: resolveStatePath(statePath),
    shop,
    removedEnvIds,
    removed: true,
    cleanDelete: true,
    deleteFiles: true,
    ...(deletedPaths[0] === undefined ? {} : { deletedPath: deletedPaths[0] }),
    deletedPaths,
    killed,
  };
}

export async function getManagerStatus(statePath = DEFAULT_STATE_PATH, envIdInput, options = {}) {
  const state = saveManagerState(loadManagerState(statePath), statePath, { now: options.now });
  const shops =
    envIdInput === undefined
      ? Object.values(state.shops ?? {})
      : [getShopOrThrow(state, envIdInput)];
  const statuses = [];

  for (const shop of shops) {
    statuses.push({
      envId: shop.envId,
      loginUrl: shop.loginUrl,
      homeUrl: shop.homeUrl,
      loginState: shop.loginState,
      ports: shop.ports,
      paths: shop.paths,
      commands: shop.commands,
      runtime: options.probe === false ? undefined : await probeShopRuntime(shop),
    });
  }

  return {
    statePath: resolveStatePath(statePath),
    rootDir: state.rootDir,
    shopCount: statuses.length,
    shops: statuses,
  };
}

export function createBrowserOSPluginConfig(state, options = {}) {
  cleanupManagerState(state, options);
  const statePath = resolveStatePath(options.statePath ?? DEFAULT_STATE_PATH);
  const nodeCommand = options.nodeCommand ?? process.execPath;
  const scriptPath = options.managerScriptPath ?? managerScriptPath;
  const shops = Object.values(state.shops ?? {}).filter((shop) => shop?.enabled !== false);
  const environments = {};

  for (const shop of shops) {
    shop.ports = normalizeShopPorts(shop.ports);
    environments[shop.envId] = {
      enabled: true,
      lifecycle: {
        serverPort: shop.ports.server,
        startCommand: nodeCommand,
        startArgs: [scriptPath, 'start', shop.envId, '--state', statePath, '--json'],
        workingDir: pluginRoot,
        startupTimeoutMs: startupTimeoutMs(state.defaults),
        healthCheckIntervalMs: healthCheckIntervalMs(state.defaults),
      },
      profileDir: shop.paths.profileDir,
      downloadsDir: shop.paths.downloadsDir,
      uploadsDir: shop.paths.uploadsDir,
      ...(shop.proxy === undefined ? {} : { proxy: shop.proxy }),
      ...(shop.loginUrl === undefined ? {} : { loginUrl: shop.loginUrl }),
      ...(shop.homeUrl === undefined ? {} : { homeUrl: shop.homeUrl }),
      ...(shop.loggedInUrlPattern === undefined
        ? {}
        : { loggedInUrlPattern: shop.loggedInUrlPattern }),
      ...(shop.loggedInTitlePattern === undefined
        ? {}
        : { loggedInTitlePattern: shop.loggedInTitlePattern }),
      ...(shop.loggedInSelector === undefined ? {} : { loggedInSelector: shop.loggedInSelector }),
      ...(shop.loginState === undefined ? {} : { loginState: shop.loginState }),
      metadata: {
        managedBy: 'browseros-shop-manager',
        managerStatePath: statePath,
        ...(shop.loginUrl === undefined ? {} : { loginUrl: shop.loginUrl }),
        ...(shop.homeUrl === undefined ? {} : { homeUrl: shop.homeUrl }),
        ...(shop.loggedInUrlPattern === undefined
          ? {}
          : { loggedInUrlPattern: shop.loggedInUrlPattern }),
        ...(shop.loggedInTitlePattern === undefined
          ? {}
          : { loggedInTitlePattern: shop.loggedInTitlePattern }),
        ...(shop.loggedInSelector === undefined ? {} : { loggedInSelector: shop.loggedInSelector }),
        ...(shop.loginState === undefined ? {} : { loginState: shop.loginState }),
        cdpPort: shop.ports.cdp,
        serverPort: shop.ports.server,
        extensionPort: shop.ports.extension,
        oauthCallbackPort: shop.ports.oauthCallback,
      },
    };
  }

  return {
    allowlist: [...DEFAULT_BROWSEROS_ALLOWLIST],
    timeoutMs: 65_000,
    environments,
  };
}

export function createOpenClawConfigPatch(existingConfig, pluginConfig) {
  const config = structuredClone(isRecord(existingConfig) ? existingConfig : {});
  config.plugins = isRecord(config.plugins) ? config.plugins : {};
  config.plugins.allow = uniqueStrings([
    ...(Array.isArray(config.plugins.allow) ? config.plugins.allow : []),
    'browseros',
  ]);
  config.plugins.entries = isRecord(config.plugins.entries) ? config.plugins.entries : {};
  config.plugins.entries.browseros = {
    ...(isRecord(config.plugins.entries.browseros) ? config.plugins.entries.browseros : {}),
    enabled: true,
    config: pluginConfig,
  };
  config.tools = isRecord(config.tools) ? config.tools : {};
  config.tools.alsoAllow = uniqueStrings([
    ...(Array.isArray(config.tools.alsoAllow) ? config.tools.alsoAllow : []),
    ...DEFAULT_OPENCLAW_TOOL_ALLOW,
  ]);
  return config;
}

export function patchOpenClawConfigFile(configPath, pluginConfig, options = {}) {
  const resolvedConfigPath = normalizeAbsolutePath(configPath);
  const existingConfig = existsSync(resolvedConfigPath) ? readJsonFile(resolvedConfigPath) : {};
  const patched = createOpenClawConfigPatch(existingConfig, pluginConfig);
  const backupPath = `${resolvedConfigPath}.browseros-shop-manager.${timestampForFile(
    options.now ?? new Date(),
  )}.bak`;

  ensureDirectory(path.dirname(resolvedConfigPath));
  if (existsSync(resolvedConfigPath)) {
    copyFileSync(resolvedConfigPath, backupPath);
  }
  writeFileSync(resolvedConfigPath, `${JSON.stringify(patched, null, 2)}\n`, 'utf8');
  return {
    configPath: resolvedConfigPath,
    backupPath: existsSync(backupPath) ? backupPath : undefined,
    config: patched,
  };
}

export function writeJsonOutput(filePath, value) {
  const resolvedPath = normalizeAbsolutePath(filePath);
  ensureDirectory(path.dirname(resolvedPath));
  writeFileSync(resolvedPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return resolvedPath;
}

export function setupDefaultShops(statePath = DEFAULT_STATE_PATH, options = {}) {
  let state = loadManagerState(statePath);
  const shopIds = options.shopIds ?? ['shop-a', 'shop-b'];
  const shops = [];

  for (const shopId of shopIds) {
    shops.push(
      upsertShopEnvironment(state, shopId, {
        ...options,
      }),
    );
  }

  state = saveManagerState(state, statePath);
  const pluginConfig = createBrowserOSPluginConfig(state, { statePath });
  const outputPath = writeJsonOutput(options.outputPath ?? DEFAULT_LIVE_CONFIG_PATH, pluginConfig);

  return {
    state,
    shops,
    pluginConfig,
    outputPath,
  };
}

export function doctor(statePath = DEFAULT_STATE_PATH, options = {}) {
  const state = loadManagerState(statePath);
  const detected = detectBrowserOSInstall(options);
  const browserRuntime = inspectBrowserRuntime(detected.browserExe);
  const checks = [
    {
      name: 'BrowserOS browser executable',
      ok: detected.browserExe !== undefined && existsSync(detected.browserExe),
      detail: detected.browserExe,
    },
    {
      name: 'BrowserOS browser runtime dependencies',
      ok: browserRuntime.ok,
      detail: browserRuntime.detail,
    },
    {
      name: 'BrowserOS server command',
      ok: detected.serverCommand !== undefined && existsSync(detected.serverCommand),
      detail: detected.serverCommand,
    },
    {
      name: 'BrowserOS resources directory',
      ok: detected.resourcesDir !== undefined && existsSync(detected.resourcesDir),
      detail: detected.resourcesDir,
    },
    {
      name: 'Manager state',
      ok: existsSync(resolveStatePath(statePath)),
      detail: resolveStatePath(statePath),
    },
    {
      name: 'Configured shop environments',
      ok: Object.keys(state.shops ?? {}).length > 0,
      detail: `${Object.keys(state.shops ?? {}).length} shop(s)`,
    },
  ];

  return {
    statePath: resolveStatePath(statePath),
    detected,
    checks,
    ok: checks.every((check) => check.ok),
  };
}
