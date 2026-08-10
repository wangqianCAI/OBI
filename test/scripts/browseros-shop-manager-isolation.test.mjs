import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  createServerLaunch,
  loadManagerState,
  saveManagerState,
  upsertShopEnvironment,
} from '../../extensions/browseros/bin/lib/browseros-shop-manager.mjs';

function makeTempRoot(name) {
  return mkdtempSync(path.join(tmpdir(), name));
}

function makeFakeServer(rootDir) {
  const serverCommand = path.join(rootDir, 'BrowserOSServer', 'resources', 'bin', 'browseros_server.exe');
  const resourcesDir = path.join(rootDir, 'BrowserOSServer', 'resources');
  mkdirSync(path.dirname(serverCommand), { recursive: true });
  writeFileSync(serverCommand, 'before\nvar VF = 1455;\nafter\n');
  return { serverCommand, resourcesDir };
}

test('browseros shop manager isolates the BrowserOS OAuth callback port per shop', () => {
  const rootDir = makeTempRoot('browseros-shop-manager-oauth-isolation-');
  const fake = makeFakeServer(rootDir);
  const statePath = path.join(rootDir, 'manager', 'state.json');

  try {
    let state = loadManagerState(statePath);
    const shopA = upsertShopEnvironment(state, 'shop-a', {
      serverCommand: fake.serverCommand,
      resourcesDir: fake.resourcesDir,
    });
    const shopB = upsertShopEnvironment(state, 'shop-b', {
      serverCommand: fake.serverCommand,
      resourcesDir: fake.resourcesDir,
    });
    state = saveManagerState(state, statePath);

    assert.equal(state.shops['shop-a'].ports.oauthCallback, 9401);
    assert.equal(state.shops['shop-b'].ports.oauthCallback, 9402);

    const launchA = createServerLaunch(state.shops['shop-a']);
    const launchB = createServerLaunch(state.shops['shop-b']);

    assert.notEqual(launchA.command, fake.serverCommand);
    assert.notEqual(launchB.command, fake.serverCommand);
    assert.notEqual(launchA.command, launchB.command);
    assert.ok(existsSync(launchA.command));
    assert.ok(existsSync(launchB.command));
    assert.equal(launchA.env.BROWSEROS_OAUTH_CALLBACK_PORT, '9401');
    assert.equal(launchB.env.BROWSEROS_OAUTH_CALLBACK_PORT, '9402');
    assert.match(readFileSync(launchA.command, 'utf8'), /var VF = 9401;/);
    assert.match(readFileSync(launchB.command, 'utf8'), /var VF = 9402;/);

    assert.equal(shopA.ports.oauthCallback, 9401);
    assert.equal(shopB.ports.oauthCallback, 9402);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test('browseros shop manager derives OAuth callback ports from explicit server ports', () => {
  const rootDir = makeTempRoot('browseros-shop-manager-explicit-oauth-');
  const fake = makeFakeServer(rootDir);
  const statePath = path.join(rootDir, 'manager', 'state.json');

  try {
    const state = loadManagerState(statePath);
    const shopA = upsertShopEnvironment(state, 'pdd-shop-a', {
      serverCommand: fake.serverCommand,
      resourcesDir: fake.resourcesDir,
      cdpPort: 9102,
      serverPort: 9201,
      extensionPort: 9301,
    });
    const shopB = upsertShopEnvironment(state, 'pdd-shop-b', {
      serverCommand: fake.serverCommand,
      resourcesDir: fake.resourcesDir,
      cdpPort: 9103,
      serverPort: 9202,
      extensionPort: 9302,
    });

    assert.equal(shopA.ports.oauthCallback, 9401);
    assert.equal(shopB.ports.oauthCallback, 9402);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test('browseros shop manager uses config-only args for current BrowserOS servers', () => {
  const rootDir = makeTempRoot('browseros-shop-manager-config-only-');
  const fake = makeFakeServer(rootDir);
  const statePath = path.join(rootDir, 'manager', 'state.json');

  try {
    const state = loadManagerState(statePath);
    const shop = upsertShopEnvironment(state, 'shop-a', {
      serverCommand: fake.serverCommand,
      resourcesDir: fake.resourcesDir,
    });

    const launch = createServerLaunch(shop, {
      serverHelp: 'Options:\n  --config <path>  Path to sidecar JSON configuration file',
    });

    assert.deepEqual(launch.args, [`--config=${shop.paths.serverConfigPath}`]);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test('browseros shop manager repairs default OAuth callback on non-default server ports', () => {
  const rootDir = makeTempRoot('browseros-shop-manager-repair-oauth-');
  const fake = makeFakeServer(rootDir);
  const statePath = path.join(rootDir, 'manager', 'state.json');

  try {
    const state = loadManagerState(statePath);
    const existing = upsertShopEnvironment(state, 'pdd-shop-b', {
      serverCommand: fake.serverCommand,
      resourcesDir: fake.resourcesDir,
      cdpPort: 9103,
      serverPort: 9202,
      extensionPort: 9302,
    });
    state.shops[existing.envId].ports.oauthCallback = 9401;

    const repaired = upsertShopEnvironment(state, 'pdd-shop-b', {
      serverCommand: fake.serverCommand,
      resourcesDir: fake.resourcesDir,
    });

    assert.equal(repaired.ports.oauthCallback, 9402);
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});
