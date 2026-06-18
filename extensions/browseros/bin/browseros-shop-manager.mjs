#!/usr/bin/env node

import path from 'node:path';
import process from 'node:process';

import {
  createBrowserOSPluginConfig,
  DEFAULT_LIVE_CONFIG_PATH,
  DEFAULT_STATE_PATH,
  doctor,
  getManagerStatus,
  getShopLoginStatus,
  loadManagerState,
  openShopLogin,
  patchOpenClawConfigFile,
  removeShopEnvironment,
  saveManagerState,
  setupDefaultShops,
  startShopEnvironment,
  stopShopEnvironment,
  updateShopLoginState,
  upsertShopEnvironment,
  writeJsonOutput,
} from './lib/browseros-shop-manager.mjs';

function usage() {
  return [
    'Usage: node scripts/browseros-shop-manager.mjs <command> [options]',
    '',
    'Commands:',
    '  setup                         Create shop-a/shop-b and write live plugin config.',
    '  add-shop <envId>              Add or update one shop environment.',
    '  remove-shop <envId>           Remove one shop from manager state.',
    '  open-login <envId>            Start the shop and open its configured login page.',
    '  mark-login <envId> --status ready|expired|login-required',
    '                                Record the human login/onboarding state.',
    '  login-status [envId]          Show login readiness and next required action.',
    '  start <envId>                 Start or reuse one shop browser + BrowserOS server.',
    '  stop <envId>                  Stop one manager-started shop environment.',
    '  status [envId]                Show shop config and health.',
    '  export-config                 Write BrowserOS plugin config from manager state.',
    '  patch-openclaw --config FILE  Patch a real OpenClaw config with managed shops.',
    '  doctor                        Check BrowserOS executable/server/resources discovery.',
    '',
    'Common options:',
    `  --state <file>                Manager state path. Default: ${DEFAULT_STATE_PATH}`,
    '  --json                        Print JSON.',
    '  --browser-exe <file>          BrowserOS/Chromium executable override.',
    '  --server-command <file>       browseros_server executable override.',
    '  --resources-dir <dir>         BrowserOS resources directory override.',
    '  --platform <id>               Platform id such as pinduoduo or tiktok.',
    '  --login-url <url>             Shop backend login URL.',
    '  --home-url <url>              Shop backend home/list URL after login.',
    '  --delete-files                Delete the managed shop profile/download/upload files.',
    '  --no-write                    Print export-config JSON without writing a file.',
    '',
    'Examples:',
    '  node scripts/browseros-shop-manager.mjs setup --json',
    '  node scripts/browseros-shop-manager.mjs add-shop pdd-main --platform pinduoduo --login-url https://example.invalid/login --json',
    '  node scripts/browseros-shop-manager.mjs open-login pdd-main --json',
    '  node scripts/browseros-shop-manager.mjs mark-login pdd-main --status ready --json',
    '  node scripts/browseros-shop-manager.mjs start shop-a --json',
    '  node scripts/browseros-shop-manager.mjs patch-openclaw --config %USERPROFILE%\\.openclaw\\openclaw.json',
  ].join('\n');
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const command = args.shift();
  const options = {
    _: [],
    json: false,
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === '--json') {
      options.json = true;
      continue;
    }
    if (arg.startsWith('--') && arg.includes('=')) {
      const [key, ...rest] = arg.slice(2).split('=');
      options[toCamelCase(key)] = rest.join('=');
      continue;
    }
    if (arg.startsWith('--')) {
      const key = toCamelCase(arg.slice(2));
      const next = args[index + 1];
      if (next === undefined || next.startsWith('--')) {
        options[key] = true;
        continue;
      }
      options[key] = next;
      index += 1;
      continue;
    }
    options._.push(arg);
  }

  return {
    command,
    options,
  };
}

function toCamelCase(value) {
  return value.replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());
}

function asString(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function asBoolean(value) {
  return value === true || value === 'true';
}

function asNumber(value) {
  if (value === undefined || value === true) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function resolveMaybePath(value) {
  const text = asString(value);
  return text === undefined ? undefined : path.resolve(text);
}

function getStatePath(options) {
  return resolveMaybePath(options.state) ?? DEFAULT_STATE_PATH;
}

function getAddShopOptions(options) {
  return {
    browserExe: resolveMaybePath(options.browserExe),
    serverCommand: resolveMaybePath(options.serverCommand),
    resourcesDir: resolveMaybePath(options.resourcesDir),
    name: asString(options.name),
    platform: asString(options.platform),
    loginUrl: asString(options.loginUrl),
    homeUrl: asString(options.homeUrl),
    loggedInUrlPattern: asString(options.loggedInUrlPattern),
    loggedInTitlePattern: asString(options.loggedInTitlePattern),
    loggedInSelector: asString(options.loggedInSelector),
    shopId: asString(options.shopId),
    accountId: asString(options.accountId),
    proxyId: asString(options.proxyId),
    proxy: asString(options.proxy),
    cdpPort: asNumber(options.cdpPort),
    serverPort: asNumber(options.serverPort),
    extensionPort: asNumber(options.extensionPort),
    enabled: options.enabled === undefined ? undefined : asBoolean(options.enabled),
  };
}

function printResult(value, options) {
  if (options.json) {
    console.log(JSON.stringify(value, null, 2));
    return;
  }

  if (Array.isArray(value?.checks)) {
    for (const check of value.checks) {
      console.log(`${check.ok ? 'PASS' : 'FAIL'} ${check.name}: ${check.detail ?? ''}`);
    }
    console.log(value.ok ? 'OK' : 'NOT READY');
    return;
  }

  if (Array.isArray(value?.shops)) {
    for (const shop of value.shops) {
      if (shop.runtime !== undefined && shop.ports !== undefined) {
        const health = shop.runtime?.health?.ok ? 'healthy' : 'down';
        const cdp = shop.runtime?.cdp?.ok ? 'cdp-ready' : 'cdp-down';
        console.log(
          `${shop.envId}: ${health}, ${cdp}, mcp=http://127.0.0.1:${shop.ports.server}/mcp`,
        );
        continue;
      }
      const status = shop.loginState?.status ?? 'unknown';
      const platform = shop.platform === undefined ? '' : ` platform=${shop.platform}`;
      console.log(
        `${shop.envId}:${platform} login=${status} next=${shop.requiredAction ?? 'none'}`,
      );
    }
    return;
  }

  if (value?.shop?.envId !== undefined) {
    console.log(`${value.shop.envId}: ${JSON.stringify(value)}`);
    return;
  }

  console.log(JSON.stringify(value, null, 2));
}

async function run() {
  const { command, options } = parseArgs(process.argv);
  const statePath = getStatePath(options);

  try {
    if (command === undefined || command === 'help' || command === '--help' || command === '-h') {
      console.log(usage());
      return;
    }

    if (command === 'setup') {
      const result = setupDefaultShops(statePath, {
        ...getAddShopOptions(options),
        outputPath: resolveMaybePath(options.output) ?? DEFAULT_LIVE_CONFIG_PATH,
      });
      printResult(
        {
          statePath,
          outputPath: result.outputPath,
          shops: result.shops.map((shop) => ({
            envId: shop.envId,
            ports: shop.ports,
            paths: shop.paths,
            commands: shop.commands,
          })),
        },
        options,
      );
      return;
    }

    if (command === 'add-shop') {
      const envId = options._.at(0);
      if (envId === undefined) {
        throw new Error('add-shop requires <envId>');
      }
      let state = loadManagerState(statePath);
      const shop = upsertShopEnvironment(state, envId, getAddShopOptions(options));
      state = saveManagerState(state, statePath);
      printResult({ statePath, shop: state.shops[shop.envId] }, options);
      return;
    }

    if (command === 'remove-shop' || command === 'delete-shop') {
      const envId = options._.at(0);
      if (envId === undefined) {
        throw new Error(`${command} requires <envId>`);
      }
      const result = await removeShopEnvironment(statePath, envId, {
        deleteFiles: asBoolean(options.deleteFiles),
      });
      printResult(result, options);
      return;
    }

    if (command === 'open-login') {
      const envId = options._.at(0);
      if (envId === undefined) {
        throw new Error('open-login requires <envId>');
      }
      const result = await openShopLogin(statePath, envId, {
        url: asString(options.url),
        headless: asBoolean(options.headless),
      });
      printResult(result, options);
      return;
    }

    if (command === 'mark-login') {
      const envId = options._.at(0);
      if (envId === undefined) {
        throw new Error('mark-login requires <envId>');
      }
      const status = asString(options.status) ?? 'ready';
      const result = updateShopLoginState(statePath, envId, status, {
        note: asString(options.note),
      });
      printResult(result, options);
      return;
    }

    if (command === 'login-status') {
      const result = await getShopLoginStatus(statePath, options._.at(0), {
        probePages: asBoolean(options.probePages),
      });
      printResult(result, options);
      return;
    }

    if (command === 'start') {
      const envId = options._.at(0);
      if (envId === undefined) {
        throw new Error('start requires <envId>');
      }
      const result = await startShopEnvironment(statePath, envId, {
        headless: asBoolean(options.headless),
      });
      printResult(result, options);
      return;
    }

    if (command === 'stop') {
      const envId = options._.at(0);
      if (envId === undefined) {
        throw new Error('stop requires <envId>');
      }
      const result = await stopShopEnvironment(statePath, envId);
      printResult(result, options);
      return;
    }

    if (command === 'status') {
      const result = await getManagerStatus(statePath, options._.at(0), {
        probe: options.probe === undefined ? true : asBoolean(options.probe),
      });
      printResult(result, options);
      return;
    }

    if (command === 'export-config') {
      const state = loadManagerState(statePath);
      const pluginConfig = createBrowserOSPluginConfig(state, { statePath });
      if (asBoolean(options.noWrite)) {
        printResult({ pluginConfig }, options);
        return;
      }
      const outputPath = writeJsonOutput(
        resolveMaybePath(options.output) ?? DEFAULT_LIVE_CONFIG_PATH,
        pluginConfig,
      );
      printResult({ outputPath, pluginConfig }, options);
      return;
    }

    if (command === 'patch-openclaw') {
      const configPath = resolveMaybePath(options.config);
      if (configPath === undefined) {
        throw new Error('patch-openclaw requires --config <file>');
      }
      const state = loadManagerState(statePath);
      const pluginConfig = createBrowserOSPluginConfig(state, { statePath });
      const result = patchOpenClawConfigFile(configPath, pluginConfig);
      printResult(result, options);
      return;
    }

    if (command === 'doctor') {
      printResult(doctor(statePath, getAddShopOptions(options)), options);
      return;
    }

    throw new Error(`Unknown command: ${command}`);
  } catch (error) {
    if (options.json) {
      console.error(
        JSON.stringify(
          {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          },
          null,
          2,
        ),
      );
    } else {
      console.error(error instanceof Error ? error.message : String(error));
      console.error('');
      console.error(usage());
    }
    process.exitCode = 1;
  }
}

await run();
