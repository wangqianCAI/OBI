import { expect, test } from 'vitest';
import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

import {
  BROWSEROS_CLEAR_TOOL_NAME,
  BROWSEROS_CLICK_TOOL_NAME,
  BROWSEROS_DRAG_AT_TOOL_NAME,
  BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
  BROWSEROS_FILL_TOOL_NAME,
  BROWSEROS_FOCUS_TOOL_NAME,
  BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  BROWSEROS_GET_CONSOLE_LOGS_TOOL_NAME,
  BROWSEROS_HOVER_AT_TOOL_NAME,
  BROWSEROS_LIST_PAGES_TOOL_NAME,
  BROWSEROS_NAVIGATE_PAGE_TOOL_NAME,
  BROWSEROS_NEW_PAGE_TOOL_NAME,
  BROWSEROS_PRESS_KEY_TOOL_NAME,
  BROWSEROS_SELECT_OPTION_TOOL_NAME,
  BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
  BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  BROWSEROS_TYPE_AT_TOOL_NAME,
  BROWSEROS_UPLOAD_FILE_TOOL_NAME,
  browserOSTools,
} from '../src/browseros-tools.js';
import {
  BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
  BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
  BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME,
  BROWSEROS_OPENCLAW_GO_BACK_TOOL_NAME,
  BROWSEROS_OPENCLAW_GO_FORWARD_TOOL_NAME,
  BROWSEROS_OPENCLAW_RELOAD_PAGE_TOOL_NAME,
  BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
  BROWSEROS_OPENCLAW_STATUS_TOOL_NAME,
  BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  BROWSEROS_OPENCLAW_TOOL_NAME,
  BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
  BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
  BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
  browserOSOpenClawCoreNamespacedToolNames,
  browserOSOpenClawFullToolNames,
  browserOSOpenClawToolNames,
  createBrowserOSOpenClawNamespacedToolName,
} from '../src/config.js';
import { createBrowserOSCallResult } from '../src/mcp-client.js';
import {
  createBrowserOSOpenClawFullTools as createBrowserOSOpenClawTools,
  createBrowserOSOpenClawCompactTools as createDefaultBrowserOSOpenClawTools,
  createBrowserOSOpenClawTools as createPublicBrowserOSOpenClawTools,
  resolveBrowserOSOpenClawExtensionRootDirFromModuleDir,
} from '../src/runtime.js';

const isolatedDefaultOpenClawHomeDir = await mkdtemp(path.join(tmpdir(), 'browseros-test-home-'));
process.env.OPENCLAW_HOME = isolatedDefaultOpenClawHomeDir;

type BrowserOSOpenClawToolResult = Awaited<
  ReturnType<ReturnType<typeof createBrowserOSOpenClawTools>[number]['execute']>
>;
type BrowserOSOpenClawDefaultTool = ReturnType<typeof createDefaultBrowserOSOpenClawTools>[number];

type EcommerceSmokeFailureLayer =
  | 'configuration'
  | 'model/orchestration'
  | 'page/context'
  | 'tool/runtime';

function makeMcpResult(text: string) {
  return createBrowserOSCallResult({
    content: [
      {
        type: 'text',
        text,
      },
    ],
  });
}

function makeMcpStructuredResult(text: string, structuredContent: Record<string, unknown>) {
  return createBrowserOSCallResult({
    content: [
      {
        type: 'text',
        text,
      },
    ],
    structuredContent,
  });
}

function makeMcpImageResult(text: string, data: string, mimeType: string) {
  return createBrowserOSCallResult({
    content: [
      {
        type: 'text',
        text,
      },
      {
        type: 'image',
        data,
        mimeType,
      },
    ],
  });
}

function getResultText(result: BrowserOSOpenClawToolResult | undefined): string | undefined {
  const item = result?.content.at(0);
  return item?.type === 'text' ? item.text : undefined;
}

function getResultStatus(result: BrowserOSOpenClawToolResult | undefined): 'ok' | 'failed' {
  return isRecord(result?.details) && result.details.status === 'failed' ? 'failed' : 'ok';
}

async function primeCompactGatewayNativeSchema(
  tool: BrowserOSOpenClawDefaultTool | undefined,
  toolName: string,
) {
  await tool?.execute(`discover-quick-reference:${toolName}`, {
    action: 'discover',
  });
  await tool?.execute(`discover-schema:${toolName}`, {
    action: 'discover',
    toolName,
  });
}

function classifyEcommerceSmokeFailure(
  result: BrowserOSOpenClawToolResult | undefined,
): EcommerceSmokeFailureLayer {
  const details = isRecord(result?.details) ? result.details : {};
  const text = `${getResultText(result) ?? ''} ${String(details.error ?? '')}`;

  if (/not allowed|denied|config|mcpUrl|disabled/i.test(text)) {
    return 'configuration';
  }
  if (/stale|not found|snapshot|active page|page context|detached/i.test(text)) {
    return 'page/context';
  }
  if (/unsupported|unknown|required|must be|not supported/i.test(text)) {
    return 'model/orchestration';
  }

  return 'tool/runtime';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function expectValidPageGraphEvidence(payload: unknown) {
  const schema = JSON.parse(
    await readFile(path.resolve('docs/schemas/page-graph-evidence.schema.json'), 'utf8'),
  );
  const ajv = new Ajv2020({
    allErrors: true,
    strict: false,
  });
  addFormats(ajv);
  const validate = ajv.compile(schema);

  expect(validate(payload)).toBe(true);
}

test('creates the BrowserOS core derived tool surface', () => {
  const tools = createBrowserOSOpenClawTools();
  const consoleLogsToolName = createBrowserOSOpenClawNamespacedToolName(
    BROWSEROS_GET_CONSOLE_LOGS_TOOL_NAME,
  );
  const hoverAtToolName = createBrowserOSOpenClawNamespacedToolName(BROWSEROS_HOVER_AT_TOOL_NAME);
  const typeAtToolName = createBrowserOSOpenClawNamespacedToolName(BROWSEROS_TYPE_AT_TOOL_NAME);
  const dragAtToolName = createBrowserOSOpenClawNamespacedToolName(BROWSEROS_DRAG_AT_TOOL_NAME);

  expect(tools.map((tool) => tool.name)).toEqual([...browserOSOpenClawFullToolNames]);
  expect(tools).toHaveLength(browserOSOpenClawFullToolNames.length);
  expect(tools.map((tool) => tool.name)).toContain(consoleLogsToolName);
  expect(tools.map((tool) => tool.name)).toContain(hoverAtToolName);
  expect(tools.map((tool) => tool.name)).toContain(typeAtToolName);
  expect(tools.map((tool) => tool.name)).toContain(dragAtToolName);
  expect(tools.map((tool) => tool.name)).toContain(BROWSEROS_OPENCLAW_RELOAD_PAGE_TOOL_NAME);
  expect(tools.map((tool) => tool.name)).toContain(BROWSEROS_OPENCLAW_GO_BACK_TOOL_NAME);
  expect(tools.map((tool) => tool.name)).toContain(BROWSEROS_OPENCLAW_GO_FORWARD_TOOL_NAME);
  expect(tools.map((tool) => tool.name)).toContain(BROWSEROS_OPENCLAW_WAIT_TOOL_NAME);
  expect(tools.map((tool) => tool.name)).toContain(
    BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
  );
  expect(tools.map((tool) => tool.name)).toContain(BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME);
  expect(tools.map((tool) => tool.name)).toContain(
    BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  );
  expect(tools.map((tool) => tool.name)).toContain(BROWSEROS_OPENCLAW_TYPE_TOOL_NAME);
  expect(tools.map((tool) => tool.name)).toContain(BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME);
  expect(tools.map((tool) => tool.name)).toContain(BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME);
  expect(tools.map((tool) => tool.name)).toContain(BROWSEROS_OPENCLAW_STATUS_TOOL_NAME);
  expect(tools.map((tool) => tool.name)).toContain(BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME);
  expect(tools.map((tool) => tool.name)).toContain(
    BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
  );
  expect(browserOSOpenClawToolNames).toEqual([
    'browseros',
    BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
    ...browserOSOpenClawCoreNamespacedToolNames,
  ]);
});

test('creates the default core BrowserOS public tool surface', () => {
  const tools = createPublicBrowserOSOpenClawTools();

  expect(tools.map((tool) => tool.name)).toEqual([...browserOSOpenClawToolNames]);
  expect(tools).toHaveLength(browserOSOpenClawToolNames.length);
  expect(tools[0]?.parameters).toMatchObject({
    additionalProperties: true,
  });
  expect(tools[0]?.parameters).toMatchObject({
    properties: {
      action: {
        enum: ['discover', 'environment', 'routeGraph', 'status', 'native'],
      },
      mode: {
        enum: ['list', 'confirm', 'add', 'delete', 'status', 'enable', 'disable', 'build', 'plan'],
      },
      routeMapSelection: {
        enum: ['deterministic', 'local', 'cloud'],
      },
      toolName: {
        type: 'string',
      },
      context: {
        type: 'object',
      },
      shopConfirmationId: {
        type: 'string',
      },
    },
  });
  expect(tools.map((tool) => tool.name)).toContain(
    createBrowserOSOpenClawNamespacedToolName(BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME),
  );
  expect(tools.map((tool) => tool.name)).toContain(
    createBrowserOSOpenClawNamespacedToolName(BROWSEROS_UPLOAD_FILE_TOOL_NAME),
  );
  expect(tools.map((tool) => tool.name)).toContain(
    BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME,
  );
  expect(
    tools.map((tool) => tool.name).includes(createBrowserOSOpenClawNamespacedToolName('get_dom')),
  ).toBe(false);
  expect(
    (tools[0]?.parameters as { properties?: { toolName?: { enum?: unknown[] } } }).properties
      ?.toolName?.enum,
  ).toBeUndefined();
});

test('creates the compact BrowserOS gateway-only tool surface', () => {
  const tools = createDefaultBrowserOSOpenClawTools();

  expect(tools.map((tool) => tool.name)).toEqual(['browseros']);
  expect(tools).toHaveLength(1);
});

test('browseros_get_attachment_paths resolves OpenClaw inbound media paths in user image order', async () => {
  const openClawHomeDir = await mkdtemp(path.join(tmpdir(), 'browseros-attachments-'));
  const sessionKey = 'agent:main:dashboard:test-attachments';
  const sessionsDir = path.join(openClawHomeDir, 'agents', 'main', 'sessions');
  const inboundDir = path.join(openClawHomeDir, 'media', 'inbound');
  const sessionFile = path.join(sessionsDir, 'session-a.jsonl');
  await mkdir(sessionsDir, { recursive: true });
  await mkdir(inboundDir, { recursive: true });

  const imageOne = Buffer.from('browseros-image-one');
  const imageTwo = Buffer.from('browseros-image-two');
  const imageOnePath = path.join(inboundDir, 'first.jpg');
  const imageTwoPath = path.join(inboundDir, 'second.jpg');

  await writeFile(imageTwoPath, imageTwo);
  await writeFile(imageOnePath, imageOne);
  await writeFile(
    path.join(sessionsDir, 'sessions.json'),
    JSON.stringify({
      [sessionKey]: {
        sessionFile,
      },
    }),
  );
  await writeFile(
    sessionFile,
    `${JSON.stringify({
      type: 'message',
      timestamp: '2026-06-08T05:00:00.000Z',
      message: {
        role: 'user',
        content: [
          { type: 'text', text: 'upload image 1 and image 2' },
          {
            type: 'image',
            data: imageOne.toString('base64'),
            mimeType: 'image/jpeg',
          },
          {
            type: 'image',
            data: imageTwo.toString('base64'),
            mimeType: 'image/jpeg',
          },
        ],
      },
    })}\n`,
  );

  const tool = createPublicBrowserOSOpenClawTools({
    sessionKey,
    openClawHomeDir,
  }).find((item) => item.name === BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME);
  const result = await tool?.execute('resolve-attachments', { includeHashes: true });
  const payload = JSON.parse(getResultText(result) ?? '{}') as {
    paths?: string[];
    attachmentPaths?: Array<{ attachmentIndex?: number; path?: string; source?: string }>;
  };

  expect(getResultStatus(result)).toBe('ok');
  expect(payload.paths).toEqual([imageOnePath, imageTwoPath]);
  expect(payload.attachmentPaths?.map((item) => item.attachmentIndex)).toEqual([1, 2]);
  expect(payload.attachmentPaths?.map((item) => item.source)).toEqual([
    'openclaw-media-inbound',
    'openclaw-media-inbound',
  ]);
});

test('browseros_get_attachment_paths stages session images when inbound media is missing', async () => {
  const openClawHomeDir = await mkdtemp(path.join(tmpdir(), 'browseros-stage-attachments-'));
  const sessionKey = 'agent:main:dashboard:test-stage-attachments';
  const sessionsDir = path.join(openClawHomeDir, 'agents', 'main', 'sessions');
  const sessionFile = path.join(sessionsDir, 'session-b.jsonl');
  await mkdir(sessionsDir, { recursive: true });
  await writeFile(
    path.join(sessionsDir, 'sessions.json'),
    JSON.stringify({
      [sessionKey]: {
        sessionFile,
      },
    }),
  );

  const image = Buffer.from('browseros-missing-inbound-image');
  await writeFile(
    sessionFile,
    `${JSON.stringify({
      type: 'message',
      timestamp: '2026-06-08T05:10:00.000Z',
      message: {
        role: 'user',
        content: [
          { type: 'text', text: 'upload the attached image' },
          {
            type: 'image',
            data: image.toString('base64'),
            mimeType: 'image/png',
          },
        ],
      },
    })}\n`,
  );

  const tool = createPublicBrowserOSOpenClawTools({
    sessionKey,
    openClawHomeDir,
  }).find((item) => item.name === BROWSEROS_OPENCLAW_GET_ATTACHMENT_PATHS_TOOL_NAME);
  const result = await tool?.execute('stage-attachments', {});
  const payload = JSON.parse(getResultText(result) ?? '{}') as {
    paths?: string[];
    attachmentPaths?: Array<{ source?: string }>;
  };

  expect(getResultStatus(result)).toBe('ok');
  expect(payload.paths).toHaveLength(1);
  expect(payload.attachmentPaths?.[0]?.source).toBe('staged-from-session');
  expect(await readFile(payload.paths?.[0] ?? '')).toEqual(image);
});

test('compact BrowserOS gateway explains root-level native arguments', async () => {
  const tool = createDefaultBrowserOSOpenClawTools()[0];

  const result = await tool?.execute('misnested-native-args', {
    action: 'native',
    toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    page: 3,
    expression: 'document.title',
  });
  const text = getResultText(result) ?? '';
  const details = result?.details as
    | {
        error?: string;
        misplacedRootKeys?: string[];
        correctedShape?: {
          action?: string;
          toolName?: string;
          args?: Record<string, unknown>;
        };
        schemaHint?: string;
      }
    | undefined;

  expect(getResultStatus(result)).toBe('failed');
  expect(text).toContain('nested incorrectly');
  expect(details?.error).toContain('nested incorrectly');
  expect(details?.misplacedRootKeys).toEqual(['page', 'expression']);
  expect(details?.correctedShape).toEqual({
    action: 'native',
    toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    args: {
      page: 3,
      expression: 'document.title',
    },
  });
  expect(details?.schemaHint).toContain('"action": "discover"');
});

test('compact BrowserOS discover action returns native tool parameters on demand', async () => {
  const tool = createDefaultBrowserOSOpenClawTools()[0];

  await tool?.execute('discover-before-native-schema', {
    action: 'discover',
  });

  const result = await tool?.execute('discover-native-snapshot', {
    action: 'discover',
    toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  });
  const payload = JSON.parse(getResultText(result) ?? '{}') as {
    action?: string;
    kind?: string;
    toolName?: string;
    parameters?: {
      required?: string[];
      properties?: Record<string, unknown>;
    };
    callShape?: {
      action?: string;
      toolName?: string;
    };
  };

  expect(payload.action).toBe('discover');
  expect(payload.kind).toBe('native');
  expect(payload.toolName).toBe(BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME);
  expect(payload.parameters?.required).toEqual(['page']);
  expect(payload.parameters?.properties?.page).toMatchObject({ type: 'number' });
  expect(payload.parameters?.properties?.envId).toBeUndefined();
  expect(payload.callShape).toMatchObject({
    action: 'native',
    toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  });
  expect(result?.details).toMatchObject({
    status: 'ok',
    action: 'discover',
    discoverMode: 'schema',
    schemaTarget: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  });
});

test('compact BrowserOS discover requires quick reference before exact schema', async () => {
  const tool = createDefaultBrowserOSOpenClawTools()[0];

  const result = await tool?.execute('discover-schema-before-quick-reference', {
    action: 'discover',
    toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  });

  expect(getResultStatus(result)).toBe('failed');
  expect(getResultText(result)).toContain('quick reference is required');
  expect(result?.details).toMatchObject({
    action: 'discover',
    nativeToolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    next: {
      quickReference: { action: 'discover' },
    },
  });
});

test('compact BrowserOS discover action returns the native tool quick reference', async () => {
  const tool = createDefaultBrowserOSOpenClawTools()[0];

  const result = await tool?.execute('discover-quick-reference', {
    action: 'discover',
  });
  const payload = JSON.parse(getResultText(result) ?? '{}') as {
    action?: string;
    mode?: string;
    toolQuickReference?: Array<{
      name?: string;
      category?: string;
      purpose?: string;
      access?: string;
      schema?: Record<string, unknown>;
    }>;
    workflowHints?: string[];
    next?: { exactSchema?: Record<string, unknown> };
  };

  expect(payload.action).toBe('discover');
  expect(payload.mode).toBe('quick_reference');
  expect(payload.toolQuickReference).toHaveLength(browserOSTools.length);
  expect(
    payload.toolQuickReference?.some(
      (entry) =>
        entry.name === BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME &&
        entry.category === 'content-observation' &&
        entry.purpose === 'Get an accessibility snapshot of the current BrowserOS page.',
    ),
  ).toBe(true);
  expect(payload.toolQuickReference?.[0]).not.toHaveProperty('access');
  expect(payload.toolQuickReference?.[0]).not.toHaveProperty('schema');
  expect(payload.next?.exactSchema).toEqual({
    action: 'discover',
    toolName: '<native BrowserOS tool name>',
  });
  expect(payload.workflowHints).toEqual(
    expect.arrayContaining([
      expect.stringContaining('Never switch to shop-a/shop-b as fallback'),
      expect.stringContaining('list_pages, then get_active_page, then take_snapshot'),
    ]),
  );
  expect(result?.details).toMatchObject({
    status: 'ok',
    action: 'discover',
    discoverMode: 'quick_reference',
    nativeToolCount: browserOSTools.length,
  });
});

test('compact BrowserOS discover query is only a compatibility quick-reference path', async () => {
  const tool = createDefaultBrowserOSOpenClawTools()[0];

  const result = await tool?.execute('discover-query-compatibility', {
    action: 'discover',
    query: 'snapshot',
  });
  const payload = JSON.parse(getResultText(result) ?? '{}') as {
    legacyQuery?: string;
    queryCompatibility?: string;
    toolQuickReference?: Array<{ name?: string }>;
  };

  expect(payload.legacyQuery).toBe('snapshot');
  expect(payload.queryCompatibility).toContain('deprecated');
  expect(payload.toolQuickReference).toHaveLength(browserOSTools.length);
  expect(
    payload.toolQuickReference?.some((entry) => entry.name === BROWSEROS_CLICK_TOOL_NAME),
  ).toBe(true);
});

test('compact BrowserOS native action requires exact schema discovery first', async () => {
  const tool = createDefaultBrowserOSOpenClawTools()[0];

  await tool?.execute('discover-before-native-without-schema', {
    action: 'discover',
  });
  const result = await tool?.execute('native-before-schema', {
    action: 'native',
    toolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
    args: {},
  });

  expect(getResultStatus(result)).toBe('failed');
  expect(getResultText(result)).toContain('discover(toolName) is required');
  expect(result?.details).toMatchObject({
    action: 'native',
    nativeToolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
    next: {
      exactSchema: { action: 'discover', toolName: BROWSEROS_LIST_PAGES_TOOL_NAME },
    },
  });
});

test('compact BrowserOS environment action lists and confirms controlled shops', async () => {
  const tool = createDefaultBrowserOSOpenClawTools({
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          mcpUrl: 'http://127.0.0.1:9239/mcp',
        },
        'shop-b': {
          displayName: 'TikTok Main Store',
          shopId: 'shop-b',
          mcpUrl: 'http://127.0.0.1:9240/mcp',
        },
      },
    },
  })[0];

  const listResult = await tool?.execute('environment-list', {
    action: 'environment',
    mode: 'list',
  });
  const listPayload = JSON.parse(getResultText(listResult) ?? '{}') as {
    controlledShops?: Array<{ envId?: string; status?: string; mcpUrl?: string }>;
    next?: { afterUserConfirms?: Record<string, unknown> };
  };

  expect(listPayload.controlledShops).toMatchObject([
    {
      envId: 'shop-a',
      status: 'configured',
      mcpUrl: 'http://127.0.0.1:9239/mcp',
    },
    {
      envId: 'shop-b',
      status: 'configured',
      mcpUrl: 'http://127.0.0.1:9240/mcp',
    },
  ]);
  expect(listPayload.next?.afterUserConfirms).toEqual({
    action: 'environment',
    mode: 'confirm',
    context: { envId: '<chosen-env-id>' },
  });

  const confirmResult = await tool?.execute('environment-confirm', {
    action: 'environment',
    mode: 'confirm',
    context: {
      envId: 'shop-a',
    },
  });
  const confirmPayload = JSON.parse(getResultText(confirmResult) ?? '{}') as {
    status?: string;
    shopConfirmationId?: string;
    context?: { envId?: string };
    confirmation?: { remembered?: boolean; confirmedAt?: string };
  };

  expect(confirmPayload.status).toBe('confirmed');
  expect(confirmPayload.context?.envId).toBe('shop-a');
  expect(confirmPayload.shopConfirmationId?.startsWith('browseros-confirm:shop-a:')).toBe(true);
  expect(confirmPayload.confirmation?.remembered).toBe(true);
  expect(confirmPayload.confirmation?.confirmedAt).toBeTruthy();
});

test('compact BrowserOS empty gateway call reports an explicit empty shop list', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-empty-shop-list-'));
  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {
      environments: {},
    },
  })[0];

  const result = await tool?.execute('environment-list-empty', {});
  const payload = JSON.parse(getResultText(result) ?? '{}') as {
    controlledShopCount?: number;
    hasControlledShops?: boolean;
    prompt?: string;
    controlledShops?: unknown[];
    next?: unknown;
  };

  expect(getResultStatus(result)).toBe('ok');
  expect(result?.details).toMatchObject({
    action: 'environment',
    mode: 'list',
    controlledShopCount: 0,
  });
  expect(payload).toMatchObject({
    controlledShopCount: 0,
    hasControlledShops: false,
    controlledShops: [],
  });
  expect(payload.prompt).toContain('there are no shops');
  expect(payload.prompt).toContain('environment mode add');
  expect(payload.prompt).toContain('context.envId');
  expect(payload.next).toBeUndefined();
});

test('compact BrowserOS environment action rejects rename because envId is the only name', async () => {
  const tool = createDefaultBrowserOSOpenClawTools({
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          mcpUrl: 'http://127.0.0.1:9239/mcp',
        },
      },
    },
  })[0];

  const renameResult = await tool?.execute('environment-rename', {
    action: 'environment',
    mode: 'rename',
    context: {
      envId: 'shop-a',
    },
    displayName: 'PDD Primary Store',
  });
  expect(getResultStatus(renameResult)).toBe('failed');
  expect(getResultText(renameResult)).toContain('mode is not supported');
});

test('compact BrowserOS environment action adds a local shop with auto ports', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-local-shop-'));
  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          lifecycle: {
            serverPort: 9201,
          },
        },
      },
    },
  })[0];

  const addResult = await tool?.execute('environment-add-shop-c', {
    action: 'environment',
    mode: 'add',
    context: {
      envId: 'shop-c',
    },
    displayName: 'Shop C',
    platform: 'tiktok',
    loginUrl: 'https://seller.example.test/login',
  });
  const addPayload = JSON.parse(getResultText(addResult) ?? '{}') as {
    status?: string;
    context?: { envId?: string };
    lifecycle?: {
      ports?: { cdp?: number; server?: number; extension?: number };
      mcpUrl?: string;
      autoAllocatedServerPort?: boolean;
    };
    persisted?: { statePath?: string };
  };

  expect(addPayload).toMatchObject({
    status: 'added',
    context: { envId: 'shop-c' },
    lifecycle: {
      ports: {
        cdp: 9103,
        server: 9202,
        extension: 9302,
      },
      mcpUrl: 'http://127.0.0.1:9202/mcp',
      autoAllocatedServerPort: true,
    },
  });
  expect(addPayload.persisted?.statePath).toBe(
    path.join(homeDir, 'browseros-shop-manager', 'state.json'),
  );
  expect(addPayload.persisted).toMatchObject({
    source: 'browseros-shop-manager',
  });

  const managerState = JSON.parse(
    await readFile(path.join(homeDir, 'browseros-shop-manager', 'state.json'), 'utf8'),
  ) as {
    shops?: Record<
      string,
      {
        name?: string;
        platform?: string;
        ports?: { cdp?: number; server?: number; extension?: number; oauthCallback?: number };
        loginState?: { status?: string; updatedAt?: string };
      }
    >;
  };
  expect(managerState.shops?.['shop-c']).toMatchObject({
    name: 'shop-c',
    ports: {
      cdp: 9103,
      server: 9202,
      extension: 9302,
      oauthCallback: 9402,
    },
  });
  expect(managerState.shops?.['shop-c']?.platform).toBeUndefined();
  expect(managerState.shops?.['shop-c']?.loginState?.status).toBe('unknown');

  const listResult = await tool?.execute('environment-list-after-add', {
    action: 'environment',
    mode: 'list',
  });
  const listPayload = JSON.parse(getResultText(listResult) ?? '{}') as {
    controlledShops?: Array<{ envId?: string; status?: string }>;
  };
  expect(listPayload.controlledShops).toMatchObject([
    {
      envId: 'shop-a',
    },
    {
      envId: 'shop-c',
      status: 'configured',
    },
  ]);

  const confirmResult = await tool?.execute('environment-confirm-added-shop', {
    action: 'environment',
    mode: 'confirm',
    context: {
      envId: 'shop-c',
    },
  });
  const confirmPayload = JSON.parse(getResultText(confirmResult) ?? '{}') as {
    status?: string;
    shopConfirmationId?: string;
    context?: { envId?: string };
  };
  expect(confirmPayload.status).toBe('confirmed');
  expect(confirmPayload.context?.envId).toBe('shop-c');
  expect(confirmPayload.shopConfirmationId?.startsWith('browseros-confirm:shop-c:')).toBe(true);

  const deleteResult = await tool?.execute('environment-delete-added-shop', {
    action: 'environment',
    mode: 'delete',
    context: {
      envId: 'shop-c',
    },
  });
  const deletePayload = JSON.parse(getResultText(deleteResult) ?? '{}') as {
    status?: string;
    context?: { envId?: string };
    deleteFiles?: boolean;
    deletedPath?: string;
  };
  expect(deletePayload.status).toBe('deleted');
  expect(deletePayload.context?.envId).toBe('shop-c');
  expect(deletePayload.deleteFiles).toBe(true);
  expect(deletePayload.deletedPath).toBe(
    path.join(homeDir, 'browseros-shop-manager', 'shops', 'shop-c'),
  );

  const afterDeleteListResult = await tool?.execute('environment-list-after-delete', {
    action: 'environment',
    mode: 'list',
  });
  const afterDeleteListPayload = JSON.parse(getResultText(afterDeleteListResult) ?? '{}') as {
    controlledShops?: Array<{ envId?: string }>;
  };
  expect(afterDeleteListPayload.controlledShops?.some((shop) => shop.envId === 'shop-c')).toBe(
    false,
  );
});

test('compact BrowserOS environment add accepts displayName as a compatibility envId', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-add-display-name-alias-'));
  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: { environments: {} },
  })[0];

  const result = await tool?.execute('environment-add-display-name-alias', {
    action: 'environment',
    mode: 'add',
    displayName: 'shop-a',
    homeUrl: 'https://seller.example.test/home',
  });
  const payload = JSON.parse(getResultText(result) ?? '{}') as {
    status?: string;
    context?: { envId?: string };
  };

  expect(getResultStatus(result)).toBe('ok');
  expect(payload).toMatchObject({
    status: 'added',
    context: { envId: 'shop-a' },
  });

  const managerState = JSON.parse(
    await readFile(path.join(homeDir, 'browseros-shop-manager', 'state.json'), 'utf8'),
  ) as { shops?: Record<string, unknown> };
  expect(managerState.shops).toHaveProperty('shop-a');
});

test('local added BrowserOS environment routes readonly native calls', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-local-route-'));
  const calls: Array<{ mcpUrl: string; toolName: string; args: Record<string, unknown> }> = [];
  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {
      environments: {
        'shop-a': {
          lifecycle: {
            serverPort: 9201,
          },
        },
      },
    },
    async probeLifecycleHealth() {
      return { ok: true, status: 200 };
    },
    createMcpClient(mcpUrl) {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ mcpUrl, toolName, args });
          return makeMcpResult('[]');
        },
      };
    },
  })[0];

  await tool?.execute('environment-add-shop-c-route', {
    action: 'environment',
    mode: 'add',
    context: {
      envId: 'shop-c',
    },
  });
  await primeCompactGatewayNativeSchema(tool, BROWSEROS_LIST_PAGES_TOOL_NAME);

  const nativeResult = await tool?.execute('native-list-pages-added-shop', {
    action: 'native',
    context: {
      envId: 'shop-c',
    },
    toolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
    args: {},
  });

  expect(getResultStatus(nativeResult)).toBe('ok');
  expect(calls).toEqual([
    {
      mcpUrl: 'http://127.0.0.1:9202/mcp',
      toolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
      args: {},
    },
  ]);
});

test('compact BrowserOS environment add auto-configures a manager-backed start command', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-local-manager-add-'));
  const managerRoot = path.join(homeDir, 'manager');
  const managerScript = path.join(managerRoot, 'browseros-shop-manager.mjs');
  const managerStatePath = path.join(managerRoot, 'state.json');
  await mkdir(managerRoot, { recursive: true });
  await writeFile(
    managerScript,
    `
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const command = args[0];
const envId = args[1];
function option(flag) {
  const index = args.indexOf(flag);
  return index < 0 ? undefined : args[index + 1];
}
if (command !== 'add-shop' || envId !== 'shop-c') {
  throw new Error('unexpected command: ' + args.join(' '));
}
const statePath = option('--state');
const rootDir = path.dirname(statePath);
const shopRoot = path.join(rootDir, 'shops', envId);
const paths = {
  shopRoot,
  profileDir: path.join(shopRoot, 'profile'),
  downloadsDir: path.join(shopRoot, 'downloads'),
  uploadsDir: path.join(shopRoot, 'uploads'),
};
mkdirSync(paths.profileDir, { recursive: true });
mkdirSync(paths.downloadsDir, { recursive: true });
mkdirSync(paths.uploadsDir, { recursive: true });
const shop = {
  envId,
  enabled: true,
  name: envId,
  homeUrl: option('--home-url'),
  ports: {
    cdp: Number(option('--cdp-port')),
    server: Number(option('--server-port')),
    extension: Number(option('--extension-port')),
  },
  paths,
  loginState: {
    status: 'login-required',
    updatedAt: '2026-06-16T10:00:00.000Z',
  },
};
writeFileSync(
  statePath,
  JSON.stringify({ generatedBy: 'fake-manager', rootDir, args, shops: { [envId]: shop } }, null, 2),
);
console.log(JSON.stringify({
  statePath,
  shop,
}));
`,
  );

  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          lifecycle: {
            serverPort: 9201,
            startCommand: process.execPath,
            startArgs: [managerScript, 'start', 'shop-a', '--state', managerStatePath, '--json'],
            workingDir: managerRoot,
            startupTimeoutMs: 65_000,
            healthCheckIntervalMs: 500,
          },
          metadata: {
            managedBy: 'browseros-shop-manager',
            managerStatePath,
            cdpPort: 9102,
            serverPort: 9201,
            extensionPort: 9301,
          },
        },
      },
    },
  })[0];

  const addResult = await tool?.execute('environment-add-manager-shop-c', {
    action: 'environment',
    mode: 'add',
    context: {
      envId: 'shop-c',
    },
    displayName: 'Shop C',
    platform: 'tiktok',
    homeUrl: 'https://seller.example.test/home',
  });
  const addPayload = JSON.parse(getResultText(addResult) ?? '{}') as {
    lifecycle?: {
      autoConfiguredStartCommand?: boolean;
      manager?: { templateEnvId?: string; statePath?: string };
    };
  };

  expect(addPayload.lifecycle?.autoConfiguredStartCommand).toBe(true);
  expect(addPayload.lifecycle?.manager).toMatchObject({
    templateEnvId: 'shop-a',
    statePath: managerStatePath,
  });

  const managerState = JSON.parse(await readFile(managerStatePath, 'utf8')) as {
    args?: string[];
  };
  expect(managerState.args).toContain('add-shop');
  expect(managerState.args).toContain('shop-c');
  expect(managerState.args).toContain('--server-port');
  expect(managerState.args).toContain('9202');

  await expect(readFile(path.join(homeDir, 'browseros', 'shops.json'), 'utf8')).rejects.toThrow();

  const listResult = await tool?.execute('environment-list-manager-shop-c', {
    action: 'environment',
    mode: 'list',
  });
  const listPayload = JSON.parse(getResultText(listResult) ?? '{}') as {
    controlledShops?: Array<{ envId?: string; mcpUrl?: string }>;
  };
  expect(listPayload.controlledShops).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        envId: 'shop-c',
        mcpUrl: 'http://127.0.0.1:9202/mcp',
      }),
    ]),
  );
  const shopC = listPayload.controlledShops?.find((shop) => shop.envId === 'shop-c');
  expect(shopC).toBeDefined();
});

test('compact BrowserOS environment add bootstraps a bundled manager when no shop template exists', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-bundled-manager-add-'));
  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {},
  })[0];

  const addResult = await tool?.execute('environment-add-bundled-manager-shop-c', {
    action: 'environment',
    mode: 'add',
    context: {
      envId: 'shop-c',
    },
    displayName: 'Shop C',
    platform: 'tiktok',
    homeUrl: 'https://seller.example.test/home',
  });
  const addPayload = JSON.parse(getResultText(addResult) ?? '{}') as {
    lifecycle?: {
      autoConfiguredStartCommand?: boolean;
      manager?: { templateEnvId?: string; statePath?: string; scriptPath?: string };
      ports?: { cdp?: number; server?: number; extension?: number };
    };
  };

  expect(getResultStatus(addResult)).toBe('ok');
  expect(addPayload.lifecycle).toMatchObject({
    autoConfiguredStartCommand: true,
    manager: {
      templateEnvId: '<bundled>',
      statePath: path.join(homeDir, 'browseros-shop-manager', 'state.json'),
    },
    ports: {
      cdp: 9102,
      server: 9201,
      extension: 9301,
    },
  });
  expect(
    addPayload.lifecycle?.manager?.scriptPath?.endsWith(
      path.join('extensions', 'browseros', 'bin', 'browseros-shop-manager.mjs'),
    ),
  ).toBe(true);
  const bundledManagerScriptPath = addPayload.lifecycle?.manager?.scriptPath;
  if (bundledManagerScriptPath === undefined) {
    throw new Error('expected bundled manager script path');
  }

  await expect(readFile(path.join(homeDir, 'browseros', 'shops.json'), 'utf8')).rejects.toThrow();
  const managerState = JSON.parse(
    await readFile(path.join(homeDir, 'browseros-shop-manager', 'state.json'), 'utf8'),
  ) as {
    shops?: Record<
      string,
      {
        homeUrl?: string;
        name?: string;
        platform?: string;
        ports?: { cdp?: number; server?: number; extension?: number; oauthCallback?: number };
      }
    >;
  };
  expect(managerState.shops?.['shop-c']).toMatchObject({
    name: 'shop-c',
    homeUrl: 'https://seller.example.test/home',
    ports: {
      cdp: 9102,
      server: 9201,
      extension: 9301,
      oauthCallback: 9401,
    },
  });
  expect(managerState.shops?.['shop-c']?.platform).toBeUndefined();
});

test('compact BrowserOS repairs old local shops missing manager start command', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-local-manager-repair-'));
  const statePath = path.join(homeDir, 'browseros', 'shops.json');
  await mkdir(path.dirname(statePath), { recursive: true });
  await writeFile(
    statePath,
    `${JSON.stringify(
      {
        version: 1,
        environments: {
          'shop-c': {
            envId: 'shop-c',
            createdAt: '2026-06-16T10:00:00.000Z',
            updatedAt: '2026-06-16T10:00:00.000Z',
            config: {
              displayName: 'Shop C',
              platform: 'tiktok',
              shopId: 'shop-c',
              homeUrl: 'https://seller.example.test/home',
              lifecycle: {
                serverPort: 9203,
              },
              metadata: {
                managedBy: 'browseros-extension',
                cdpPort: 9104,
                serverPort: 9203,
                extensionPort: 9303,
              },
            },
          },
        },
      },
      null,
      2,
    )}\n`,
  );

  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {},
  })[0];

  const listResult = await tool?.execute('environment-list-repaired-shop-c', {
    action: 'environment',
    mode: 'list',
  });
  const listPayload = JSON.parse(getResultText(listResult) ?? '{}') as {
    controlledShops?: Array<{ envId?: string; displayName?: string; status?: string }>;
  };

  expect(getResultStatus(listResult)).toBe('ok');
  expect(listPayload.controlledShops).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        envId: 'shop-c',
        status: 'configured',
      }),
    ]),
  );

  const localState = JSON.parse(await readFile(statePath, 'utf8')) as {
    environments?: Record<string, unknown>;
  };
  const managerStatePath = path.join(homeDir, 'browseros-shop-manager', 'state.json');

  expect(localState.environments).toEqual({});
  const managerState = JSON.parse(await readFile(managerStatePath, 'utf8')) as {
    shops?: Record<string, { ports?: { server?: number } }>;
  };
  expect(managerState.shops?.['shop-c']?.ports?.server).toBe(9203);
});

test('resolves BrowserOS extension root for source and dist module layouts', async () => {
  const rootDir = await mkdtemp(path.join(tmpdir(), 'browseros-root-layout-'));
  const sourceBrowserOSRoot = path.join(rootDir, 'extensions', 'browseros');
  const distBrowserOSRoot = path.join(rootDir, 'dist', 'extensions', 'browseros');

  await mkdir(path.join(sourceBrowserOSRoot, 'src'), { recursive: true });
  await mkdir(path.join(sourceBrowserOSRoot, 'bin'), { recursive: true });
  await mkdir(path.join(distBrowserOSRoot, 'bin'), { recursive: true });
  await writeFile(path.join(sourceBrowserOSRoot, 'bin', 'browseros-shop-manager.mjs'), '');
  await writeFile(path.join(distBrowserOSRoot, 'bin', 'browseros-shop-manager.mjs'), '');

  expect(
    resolveBrowserOSOpenClawExtensionRootDirFromModuleDir(path.join(sourceBrowserOSRoot, 'src')),
  ).toBe(sourceBrowserOSRoot);

  expect(resolveBrowserOSOpenClawExtensionRootDirFromModuleDir(distBrowserOSRoot)).toBe(
    distBrowserOSRoot,
  );
});

test('compact BrowserOS environment add upgrades an existing local shop with a manager-backed start command', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-local-manager-upgrade-'));
  const managerRoot = path.join(homeDir, 'manager');
  const managerScript = path.join(managerRoot, 'browseros-shop-manager.mjs');
  const managerStatePath = path.join(managerRoot, 'state.json');
  await mkdir(managerRoot, { recursive: true });
  await writeFile(
    managerScript,
    `
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const command = args[0];
const envId = args[1];
function option(flag) {
  const index = args.indexOf(flag);
  return index < 0 ? undefined : args[index + 1];
}
if (command !== 'add-shop' || envId !== 'shop-c') {
  throw new Error('unexpected command: ' + args.join(' '));
}
const statePath = option('--state');
const rootDir = path.dirname(statePath);
const shopRoot = path.join(rootDir, 'shops', envId);
const paths = {
  shopRoot,
  profileDir: path.join(shopRoot, 'profile'),
  downloadsDir: path.join(shopRoot, 'downloads'),
  uploadsDir: path.join(shopRoot, 'uploads'),
};
mkdirSync(paths.profileDir, { recursive: true });
mkdirSync(paths.downloadsDir, { recursive: true });
mkdirSync(paths.uploadsDir, { recursive: true });
const shop = {
  envId,
  enabled: true,
  name: option('--name'),
  platform: option('--platform'),
  shopId: option('--shop-id'),
  accountId: option('--account-id'),
  proxyId: option('--proxy-id'),
  homeUrl: option('--home-url'),
  ports: {
    cdp: Number(option('--cdp-port')),
    server: Number(option('--server-port')),
    extension: Number(option('--extension-port')),
  },
  paths,
};
writeFileSync(
  statePath,
  JSON.stringify({ generatedBy: 'fake-manager', rootDir, args, shops: { [envId]: shop } }, null, 2),
);
console.log(JSON.stringify({
  statePath,
  shop,
}));
`,
  );

  const staticConfig = {
    defaultEnvId: 'shop-a',
    environments: {
      'shop-a': {
        displayName: 'PDD Main Store',
        shopId: 'shop-a',
        lifecycle: {
          serverPort: 9201,
          startCommand: process.execPath,
          startArgs: [managerScript, 'start', 'shop-a', '--state', managerStatePath, '--json'],
          workingDir: managerRoot,
          startupTimeoutMs: 65_000,
          healthCheckIntervalMs: 500,
        },
        metadata: {
          managedBy: 'browseros-shop-manager',
          managerStatePath,
          cdpPort: 9102,
          serverPort: 9201,
          extensionPort: 9301,
        },
      },
    },
  };
  const localStatePath = path.join(homeDir, 'browseros', 'shops.json');
  await mkdir(path.dirname(localStatePath), { recursive: true });
  await writeFile(
    localStatePath,
    `${JSON.stringify(
      {
        version: 1,
        environments: {
          'shop-c': {
            envId: 'shop-c',
            createdAt: '2026-06-16T10:00:00.000Z',
            updatedAt: '2026-06-16T10:00:00.000Z',
            config: {
              displayName: 'shop-c',
              shopId: 'shop-c',
              homeUrl: 'https://seller.example.test/home',
              lifecycle: {
                serverPort: 9202,
              },
              metadata: {
                managedBy: 'browseros-extension',
                cdpPort: 9103,
                serverPort: 9202,
                extensionPort: 9302,
              },
            },
          },
        },
      },
      null,
      2,
    )}\n`,
  );

  const upgradeTool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: staticConfig,
  })[0];
  const upgradeResult = await upgradeTool?.execute('environment-upgrade-manager-shop-c', {
    action: 'environment',
    mode: 'add',
    context: {
      envId: 'shop-c',
    },
  });
  const upgradePayload = JSON.parse(getResultText(upgradeResult) ?? '{}') as {
    status?: string;
    lifecycle?: {
      autoConfiguredStartCommand?: boolean;
      ports?: { cdp?: number; server?: number; extension?: number };
    };
    persisted?: { upgradedExistingLocalEnvironment?: boolean };
  };

  expect(upgradePayload.status).toBe('added');
  expect(upgradePayload.persisted?.upgradedExistingLocalEnvironment).toBe(false);
  expect(upgradePayload.lifecycle).toMatchObject({
    autoConfiguredStartCommand: true,
    ports: {
      cdp: 9103,
      server: 9202,
      extension: 9302,
    },
  });

  const managerState = JSON.parse(await readFile(managerStatePath, 'utf8')) as {
    args?: string[];
    shops?: Record<string, { homeUrl?: string; ports?: { server?: number } }>;
  };
  expect(managerState.shops?.['shop-c']).toMatchObject({
    ports: {
      server: 9202,
    },
  });
  expect(managerState.shops?.['shop-c']?.homeUrl).toBeUndefined();

  const localState = JSON.parse(
    await readFile(localStatePath, 'utf8'),
  ) as { environments?: Record<string, unknown> };
  expect(localState.environments?.['shop-c']).toBeUndefined();
});

test('compact BrowserOS environment add refuses an existing shop envId', async () => {
  const tool = createDefaultBrowserOSOpenClawTools({
    config: {
      environments: {
        'shop-a': {
          lifecycle: {
            serverPort: 9201,
          },
        },
      },
    },
  })[0];

  const result = await tool?.execute('environment-add-duplicate-shop-a', {
    action: 'environment',
    mode: 'add',
    context: {
      envId: 'shop-a',
    },
  });

  expect(getResultStatus(result)).toBe('failed');
  expect(getResultText(result)).toContain('already configured');
  expect(result?.details).toMatchObject({
    action: 'environment',
    mode: 'add',
    envId: 'shop-a',
  });
});

test('compact BrowserOS environment add rejects the reserved default envId', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-reserved-env-'));
  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {},
  })[0];

  const result = await tool?.execute('environment-add-reserved-browseros', {
    action: 'environment',
    mode: 'add',
    context: {
      envId: 'browseros',
    },
    displayName: 'Any Controlled Shop',
    shopId: 'any-shop',
    loginUrl: 'https://seller.example.test/login',
  });

  expect(getResultStatus(result)).toBe('failed');
  expect(getResultText(result)).toContain('reserved BrowserOS envId "browseros"');
});

test('compact BrowserOS manager-first resolution ignores stale local browser instance bindings', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-instance-guard-'));
  const sharedProfileDir = path.join(homeDir, 'browseros', 'shared-profile');
  const statePath = path.join(homeDir, 'browseros', 'shops.json');
  await mkdir(path.dirname(statePath), { recursive: true });
  await writeFile(
    statePath,
    `${JSON.stringify(
      {
        version: 1,
        environments: {
          'shop-a': {
            envId: 'shop-a',
            createdAt: '2026-06-16T10:00:00.000Z',
            updatedAt: '2026-06-16T10:00:00.000Z',
            config: {
              displayName: 'Shop A',
              profileDir: sharedProfileDir,
              lifecycle: {
                serverPort: 9201,
              },
              metadata: {
                managedBy: 'browseros-extension',
                cdpPort: 9102,
                serverPort: 9201,
                extensionPort: 9301,
              },
            },
          },
          'shop-b': {
            envId: 'shop-b',
            createdAt: '2026-06-16T10:01:00.000Z',
            updatedAt: '2026-06-16T10:01:00.000Z',
            config: {
              displayName: 'Shop B',
              profileDir: sharedProfileDir,
              lifecycle: {
                serverPort: 9202,
              },
              metadata: {
                managedBy: 'browseros-extension',
                cdpPort: 9103,
                serverPort: 9202,
                extensionPort: 9302,
              },
            },
          },
        },
      },
      null,
      2,
    )}\n`,
  );

  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {},
  })[0];
  const result = await tool?.execute('environment-list-stale-shared-profile', {
    action: 'environment',
    mode: 'list',
  });
  const payload = JSON.parse(getResultText(result) ?? '{}') as {
    controlledShops?: Array<{ envId?: string }>;
  };

  expect(getResultStatus(result)).toBe('ok');
  expect(payload.controlledShops?.map((shop) => shop.envId).sort()).toEqual(['shop-a', 'shop-b']);
});

test('compact BrowserOS environment delete can remove manager shop files when requested', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-local-delete-files-'));
  const shopRoot = path.join(homeDir, 'browseros-shop-manager', 'shops', 'shop-c');
  const sentinelPath = path.join(shopRoot, 'sentinel.txt');
  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
  })[0];

  await tool?.execute('environment-add-shop-c-delete-files', {
    action: 'environment',
    mode: 'add',
    context: {
      envId: 'shop-c',
    },
  });
  await mkdir(shopRoot, { recursive: true });
  await writeFile(sentinelPath, 'local profile data');

  const deleteResult = await tool?.execute('environment-delete-shop-c-files', {
    action: 'environment',
    mode: 'delete',
    context: {
      envId: 'shop-c',
    },
    deleteFiles: true,
  });
  const deletePayload = JSON.parse(getResultText(deleteResult) ?? '{}') as {
    status?: string;
    deleteFiles?: boolean;
    deletedPath?: string;
  };

  expect(deletePayload.status).toBe('deleted');
  expect(deletePayload.deleteFiles).toBe(true);
  expect(deletePayload.deletedPath).toBe(shopRoot);
  await expect(stat(shopRoot)).rejects.toThrow();

  const state = JSON.parse(
    await readFile(path.join(homeDir, 'browseros-shop-manager', 'state.json'), 'utf8'),
  ) as { shops?: Record<string, unknown> };
  expect(state.shops?.['shop-c']).toBeUndefined();
});

test('compact BrowserOS environment delete refuses OpenClaw config shops', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-config-shop-manage-'));
  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {
      environments: {
        'shop-a': {
          displayName: 'Configured Shop A',
          lifecycle: {
            serverPort: 9201,
          },
        },
      },
    },
  })[0];

  const deleteResult = await tool?.execute('environment-delete-config-shop', {
    action: 'environment',
    mode: 'delete',
    context: {
      envId: 'shop-a',
    },
    deleteFiles: true,
  });
  expect(getResultStatus(deleteResult)).toBe('failed');
  expect(getResultText(deleteResult)).toContain('OpenClaw configuration');
  expect(deleteResult?.details).toMatchObject({
    action: 'environment',
    mode: 'delete',
    envId: 'shop-a',
    configuredEnvironment: true,
  });
});

test('compact BrowserOS environment delete refuses manager-backed OpenClaw config shops', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-manager-config-shop-delete-'));
  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          displayName: 'Shop A',
          shopId: 'shop-a',
          lifecycle: {
            serverPort: 9201,
            startCommand: process.execPath,
            startArgs: ['browseros-shop-manager.mjs', 'start', 'shop-a'],
          },
          metadata: {
            managedBy: 'browseros-shop-manager',
          },
        },
        'shop-b': {
          displayName: 'Shop B',
          shopId: 'shop-b',
          lifecycle: {
            serverPort: 9202,
            startCommand: process.execPath,
            startArgs: ['browseros-shop-manager.mjs', 'start', 'shop-b'],
          },
          metadata: {
            managedBy: 'browseros-shop-manager',
          },
        },
      },
    },
  })[0];

  const deleteResult = await tool?.execute('environment-delete-manager-config-shop-a', {
    action: 'environment',
    mode: 'delete',
    context: {
      envId: 'shop-a',
    },
  });
  expect(getResultStatus(deleteResult)).toBe('failed');
  expect(getResultText(deleteResult)).toContain('OpenClaw configuration');

  const listResult = await tool?.execute('environment-list-after-manager-config-delete', {
    action: 'environment',
    mode: 'list',
  });
  const listPayload = JSON.parse(getResultText(listResult) ?? '{}') as {
    controlledShops?: Array<{ envId?: string }>;
  };
  expect(listPayload.controlledShops?.map((shop) => shop.envId)).toEqual(['shop-a', 'shop-b']);
  await expect(readFile(path.join(homeDir, 'browseros', 'shops.json'), 'utf8')).rejects.toThrow();
});

test('compact BrowserOS blocks cross-shop fallback after a target shop failure', async () => {
  const sessionKey = `cross-shop-fallback-${Date.now()}`;
  const options = {
    sessionKey,
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          mcpUrl: 'http://127.0.0.1:9239/mcp',
          allowlist: [BROWSEROS_CLICK_TOOL_NAME],
        },
        'shop-c': {
          displayName: 'TikTok Shop C',
          shopId: 'shop-c',
          mcpUrl: 'http://127.0.0.1:9241/mcp',
          allowlist: [BROWSEROS_CLICK_TOOL_NAME],
        },
      },
    },
    createMcpClient(_mcpUrl: string, environmentConfig: { shopId?: string }) {
      return {
        async callTool() {
          if (environmentConfig.shopId === 'shop-c') {
            throw new Error('shop-c BrowserOS endpoint is not ready');
          }
          return makeMcpResult('Clicked element 22');
        },
      };
    },
  };
  const tool = createDefaultBrowserOSOpenClawTools(options)[0];

  await primeCompactGatewayNativeSchema(tool, BROWSEROS_CLICK_TOOL_NAME);
  const confirmShopC = await tool?.execute('environment-confirm-shop-c-before-failure', {
    action: 'environment',
    mode: 'confirm',
    context: {
      envId: 'shop-c',
    },
  });
  const confirmShopCPayload = JSON.parse(getResultText(confirmShopC) ?? '{}') as {
    shopConfirmationId?: string;
  };

  const failedShopC = await tool?.execute('native-click-failing-shop-c', {
    action: 'native',
    context: {
      envId: 'shop-c',
    },
    toolName: BROWSEROS_CLICK_TOOL_NAME,
    shopConfirmationId: confirmShopCPayload.shopConfirmationId,
    args: {
      page: 1,
      element: 22,
    },
  });

  expect(getResultStatus(failedShopC)).toBe('failed');
  expect(getResultText(failedShopC)).toContain('shop-c BrowserOS endpoint is not ready');

  const recreatedTool = createDefaultBrowserOSOpenClawTools(options)[0];
  const confirmShopA = await recreatedTool?.execute('environment-confirm-shop-a-as-fallback', {
    action: 'environment',
    mode: 'confirm',
    context: {
      envId: 'shop-a',
    },
  });

  expect(getResultStatus(confirmShopA)).toBe('failed');
  expect(getResultText(confirmShopA)).toContain('cannot use "shop-a" as a fallback for "shop-c"');
  expect(confirmShopA?.details).toMatchObject({
    action: 'environment',
    mode: 'confirm',
    status: 'failed',
    blockReason: 'cross_shop_fallback_blocked',
    requestedEnvId: 'shop-a',
    targetEnvId: 'shop-c',
  });
});

test('controlled BrowserOS write calls without envId require shop selection before default routing', async () => {
  const clickToolName = createBrowserOSOpenClawNamespacedToolName(BROWSEROS_CLICK_TOOL_NAME);
  const clickTool = createPublicBrowserOSOpenClawTools({
    config: {
      environments: {
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          mcpUrl: 'http://127.0.0.1:9239/mcp',
          allowlist: [BROWSEROS_CLICK_TOOL_NAME],
        },
      },
    },
  }).find((candidate) => candidate.name === clickToolName);

  const result = await clickTool?.execute('direct-click-missing-env-id', {
    page: 1,
    element: 22,
  });

  expect(getResultStatus(result)).toBe('failed');
  expect(getResultText(result)).toContain('BrowserOS shop selection is required');
  expect(result?.details).toMatchObject({
    selectionRequired: true,
    selectionStatus: 'selection_required',
    reason: 'missing_exact_context_env_id',
  });
});

test('default browseros is not used when a controlled shop envId is missing', async () => {
  const tools = createPublicBrowserOSOpenClawTools({
    config: {
      defaultEnvId: 'browseros',
      environments: {
        browseros: {
          displayName: 'Default BrowserOS',
          lifecycle: {
            startCommand: 'browseros_server',
          },
        },
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          mcpUrl: 'http://127.0.0.1:9239/mcp',
          allowlist: [BROWSEROS_CLICK_TOOL_NAME],
        },
      },
    },
  });
  const listPagesTool = tools.find(
    (candidate) =>
      candidate.name === createBrowserOSOpenClawNamespacedToolName(BROWSEROS_LIST_PAGES_TOOL_NAME),
  );
  const gatewayTool = tools.find((candidate) => candidate.name === 'browseros');

  const defaultFailure = await listPagesTool?.execute('default-browseros-missing-endpoint', {});
  expect(getResultStatus(defaultFailure)).toBe('failed');
  expect(getResultText(defaultFailure)).toContain('BrowserOS shop selection is required');
  expect(defaultFailure?.details).toMatchObject({
    selectionRequired: true,
    selectionStatus: 'selection_required',
    reason: 'missing_exact_context_env_id',
  });

  const confirmShopA = await gatewayTool?.execute('confirm-shop-a-after-default-failure', {
    action: 'environment',
    mode: 'confirm',
    context: {
      envId: 'shop-a',
    },
  });
  const confirmPayload = JSON.parse(getResultText(confirmShopA) ?? '{}') as {
    status?: string;
    context?: { envId?: string };
  };

  expect(confirmPayload.status).toBe('confirmed');
  expect(confirmPayload.context?.envId).toBe('shop-a');
});

test('BrowserOS manager aliases sharing one instance are coalesced to one controlled shop', async () => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'browseros-manager-aliases-'));
  const managerStatePath = path.join(homeDir, 'browseros-shop-manager', 'state.json');
  await mkdir(path.dirname(managerStatePath), { recursive: true });
  await writeFile(
    managerStatePath,
    `${JSON.stringify(
      {
        version: 1,
        generatedBy: 'browseros-shop-manager',
        rootDir: path.join(homeDir, 'browseros-shop-manager'),
        shops: {
          browseros: {
            envId: 'browseros',
            enabled: true,
            name: 'main',
            shopId: 'browseros',
            createdAt: '2026-06-18T10:00:00.000Z',
            updatedAt: '2026-06-18T10:00:00.000Z',
            ports: {
              cdp: 9102,
              server: 9201,
              extension: 9301,
            },
            paths: {
              shopRoot: path.join(homeDir, 'browseros-shop-manager', 'shops', 'shop-a'),
              profileDir: path.join(
                homeDir,
                'browseros-shop-manager',
                'shops',
                'shop-a',
                'profile',
              ),
              downloadsDir: path.join(
                homeDir,
                'browseros-shop-manager',
                'shops',
                'shop-a',
                'downloads',
              ),
              uploadsDir: path.join(
                homeDir,
                'browseros-shop-manager',
                'shops',
                'shop-a',
                'uploads',
              ),
            },
          },
          'shop-a': {
            envId: 'shop-a',
            enabled: true,
            name: 'shop-a',
            shopId: 'shop-a',
            loginUrl: 'https://seller.example.test/login',
            createdAt: '2026-06-18T10:01:00.000Z',
            updatedAt: '2026-06-18T10:01:00.000Z',
            ports: {
              cdp: 9102,
              server: 9201,
              extension: 9301,
            },
            paths: {
              shopRoot: path.join(homeDir, 'browseros-shop-manager', 'shops', 'shop-a'),
              profileDir: path.join(
                homeDir,
                'browseros-shop-manager',
                'shops',
                'shop-a',
                'profile',
              ),
              downloadsDir: path.join(
                homeDir,
                'browseros-shop-manager',
                'shops',
                'shop-a',
                'downloads',
              ),
              uploadsDir: path.join(
                homeDir,
                'browseros-shop-manager',
                'shops',
                'shop-a',
                'uploads',
              ),
            },
          },
        },
      },
      null,
      2,
    )}\n`,
  );

  const tool = createDefaultBrowserOSOpenClawTools({
    openClawHomeDir: homeDir,
    config: {
      lifecycle: {
        serverPort: 9201,
        startCommand: process.execPath,
        startArgs: [
          path.join('bin', 'browseros-shop-manager.mjs'),
          'start',
          'shop-a',
          '--state',
          managerStatePath,
          '--json',
        ],
      },
      metadata: {
        managedBy: 'browseros-shop-manager',
        managerStatePath,
      },
    },
  })[0];

  const listResult = await tool?.execute('environment-list-coalesced-manager-aliases', {
    action: 'environment',
    mode: 'list',
  });
  const listPayload = JSON.parse(getResultText(listResult) ?? '{}') as {
    controlledShops?: Array<{ envId?: string }>;
  };

  expect(getResultStatus(listResult)).toBe('ok');
  expect(listPayload.controlledShops?.map((shop) => shop.envId)).toEqual(['shop-a']);

  const confirmResult = await tool?.execute('environment-confirm-coalesced-shop-a', {
    action: 'environment',
    mode: 'confirm',
    context: {
      envId: 'shop-a',
    },
  });
  const confirmPayload = JSON.parse(getResultText(confirmResult) ?? '{}') as {
    status?: string;
    context?: { envId?: string };
  };

  expect(confirmPayload.status).toBe('confirmed');
  expect(confirmPayload.context?.envId).toBe('shop-a');
});

test('compact BrowserOS native action requires controlled shop confirmation before write calls', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createDefaultBrowserOSOpenClawTools({
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          mcpUrl: 'http://127.0.0.1:9239/mcp',
          allowlist: [BROWSEROS_CLICK_TOOL_NAME],
        },
      },
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('Clicked element 22');
        },
      };
    },
  })[0];

  await primeCompactGatewayNativeSchema(tool, BROWSEROS_CLICK_TOOL_NAME);

  const refusedResult = await tool?.execute('native-click-unconfirmed', {
    action: 'native',
    context: {
      envId: 'shop-a',
    },
    toolName: BROWSEROS_CLICK_TOOL_NAME,
    args: {
      page: 1,
      element: 22,
    },
  });

  expect(getResultStatus(refusedResult)).toBe('failed');
  expect(calls).toEqual([]);
  expect(refusedResult?.details).toMatchObject({
    selectionRequired: true,
    selectionStatus: 'selection_required',
    reason: 'missing_shop_confirmation_id',
  });

  const confirmResult = await tool?.execute('environment-confirm-shop-a', {
    action: 'environment',
    mode: 'confirm',
    context: {
      envId: 'shop-a',
    },
  });
  const confirmPayload = JSON.parse(getResultText(confirmResult) ?? '{}') as {
    shopConfirmationId?: string;
  };
  expect(confirmPayload.shopConfirmationId?.startsWith('browseros-confirm:shop-a:')).toBe(true);

  const mismatchedResult = await tool?.execute('native-click-mismatched-confirmation', {
    action: 'native',
    context: {
      envId: 'shop-a',
    },
    toolName: BROWSEROS_CLICK_TOOL_NAME,
    args: {
      page: 1,
      element: 22,
    },
    shopConfirmationId: 'browseros-confirm:shop-a:not-the-active-token',
  });

  expect(getResultStatus(mismatchedResult)).toBe('failed');
  expect(calls).toEqual([]);
  expect(mismatchedResult?.details).toMatchObject({
    selectionRequired: true,
    selectionStatus: 'selection_required',
    reason: 'mismatched_shop_confirmation_id',
  });

  const confirmedResult = await tool?.execute('native-click-confirmed-once', {
    action: 'native',
    context: {
      envId: 'shop-a',
    },
    toolName: BROWSEROS_CLICK_TOOL_NAME,
    args: {
      page: 1,
      element: 22,
    },
  });

  expect(getResultStatus(confirmedResult)).toBe('ok');
  expect(calls).toEqual([
    {
      toolName: BROWSEROS_CLICK_TOOL_NAME,
      args: {
        page: 1,
        element: 22,
        button: 'left',
        clickCount: 1,
      },
    },
  ]);
  expect(getResultText(confirmedResult)).toBe('Clicked element 22');
});

test('core direct BrowserOS tools reuse remembered shop confirmation', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const clickToolName = createBrowserOSOpenClawNamespacedToolName(BROWSEROS_CLICK_TOOL_NAME);
  const tools = createPublicBrowserOSOpenClawTools({
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          mcpUrl: 'http://127.0.0.1:9239/mcp',
          allowlist: [BROWSEROS_CLICK_TOOL_NAME],
        },
      },
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('Clicked element 22');
        },
      };
    },
  });
  const gatewayTool = tools.find((candidate) => candidate.name === 'browseros');
  const clickTool = tools.find((candidate) => candidate.name === clickToolName);

  const refusedResult = await clickTool?.execute('direct-click-unconfirmed', {
    envId: 'shop-a',
    page: 1,
    element: 22,
  });

  expect(getResultStatus(refusedResult)).toBe('failed');
  expect(calls).toEqual([]);
  expect(refusedResult?.details).toMatchObject({
    selectionRequired: true,
    selectionStatus: 'selection_required',
    reason: 'missing_shop_confirmation_id',
  });

  await gatewayTool?.execute('environment-confirm-for-direct-tool', {
    action: 'environment',
    mode: 'confirm',
    context: {
      envId: 'shop-a',
    },
  });

  const confirmedResult = await clickTool?.execute('direct-click-confirmed', {
    envId: 'shop-a',
    page: 1,
    element: 22,
  });

  expect(getResultStatus(confirmedResult)).toBe('ok');
  expect(calls).toEqual([
    {
      toolName: BROWSEROS_CLICK_TOOL_NAME,
      args: {
        page: 1,
        element: 22,
        button: 'left',
        clickCount: 1,
      },
    },
  ]);
  expect(getResultText(confirmedResult)).toBe('Clicked element 22');
});

test('BrowserOS workflow state survives OpenClaw tool factory recreation for one session', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const clickToolName = createBrowserOSOpenClawNamespacedToolName(BROWSEROS_CLICK_TOOL_NAME);
  const options = {
    sessionKey: 'runtime-test-browseros-session-state-recreated-factory',
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          mcpUrl: 'http://127.0.0.1:9239/mcp',
          allowlist: [BROWSEROS_CLICK_TOOL_NAME],
        },
      },
    },
    createMcpClient() {
      return {
        async callTool(toolName: string, args: Record<string, unknown> = {}) {
          calls.push({ toolName, args });
          return makeMcpResult(`Clicked element ${String(args.element)}`);
        },
      };
    },
  };
  const createToolsForSession = () => createPublicBrowserOSOpenClawTools(options);
  const getTool = (name: string) => {
    const tool = createToolsForSession().find((candidate) => candidate.name === name);
    expect(tool).toBeDefined();
    return tool;
  };

  await getTool('browseros')?.execute('discover-quick-reference-recreated-factory', {
    action: 'discover',
  });

  const schemaResult = await getTool('browseros')?.execute('discover-click-recreated-factory', {
    action: 'discover',
    toolName: BROWSEROS_CLICK_TOOL_NAME,
  });
  const schemaPayload = JSON.parse(getResultText(schemaResult) ?? '{}') as { toolName?: string };

  expect(getResultStatus(schemaResult)).toBe('ok');
  expect(schemaPayload.toolName).toBe(BROWSEROS_CLICK_TOOL_NAME);

  const confirmResult = await getTool('browseros')?.execute('confirm-recreated-factory', {
    action: 'environment',
    mode: 'confirm',
    context: { envId: 'shop-a' },
  });
  const confirmPayload = JSON.parse(getResultText(confirmResult) ?? '{}') as {
    shopConfirmationId?: string;
  };

  const gatewayNativeResult = await getTool('browseros')?.execute(
    'native-click-recreated-factory',
    {
      action: 'native',
      context: { envId: 'shop-a' },
      shopConfirmationId: confirmPayload.shopConfirmationId,
      toolName: BROWSEROS_CLICK_TOOL_NAME,
      args: {
        page: 1,
        element: 22,
      },
    },
  );

  expect(getResultStatus(gatewayNativeResult)).toBe('ok');

  const directResult = await getTool(clickToolName)?.execute('direct-click-recreated-factory', {
    envId: 'shop-a',
    page: 1,
    element: 23,
  });

  expect(getResultStatus(directResult)).toBe('ok');
  expect(calls).toEqual([
    {
      toolName: BROWSEROS_CLICK_TOOL_NAME,
      args: {
        page: 1,
        element: 22,
        button: 'left',
        clickCount: 1,
      },
    },
    {
      toolName: BROWSEROS_CLICK_TOOL_NAME,
      args: {
        page: 1,
        element: 23,
        button: 'left',
        clickCount: 1,
      },
    },
  ]);
});

test('core direct BrowserOS tools accept gateway-style context and args aliases', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const clickToolName = createBrowserOSOpenClawNamespacedToolName(BROWSEROS_CLICK_TOOL_NAME);
  const tools = createPublicBrowserOSOpenClawTools({
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          displayName: 'PDD Main Store',
          shopId: 'shop-a',
          mcpUrl: 'http://127.0.0.1:9239/mcp',
          allowlist: [BROWSEROS_CLICK_TOOL_NAME],
        },
        'shop-b': {
          displayName: 'PDD Backup Store',
          shopId: 'shop-b',
          mcpUrl: 'http://127.0.0.1:9240/mcp',
          allowlist: [BROWSEROS_CLICK_TOOL_NAME],
        },
      },
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('Clicked element 29');
        },
      };
    },
  });
  const gatewayTool = tools.find((candidate) => candidate.name === 'browseros');
  const clickTool = tools.find((candidate) => candidate.name === clickToolName);

  await gatewayTool?.execute('environment-confirm-for-direct-aliases', {
    action: 'environment',
    mode: 'confirm',
    context: {
      envId: 'shop-a',
    },
  });

  const confirmedResult = await clickTool?.execute('direct-click-gateway-style', {
    context: {
      envId: 'shop-a',
    },
    args: {
      page: 1,
      element: 29,
    },
  });

  expect(getResultStatus(confirmedResult)).toBe('ok');
  expect(calls).toEqual([
    {
      toolName: BROWSEROS_CLICK_TOOL_NAME,
      args: {
        page: 1,
        element: 29,
        button: 'left',
        clickCount: 1,
      },
    },
  ]);

  const envConflict = await clickTool?.execute('direct-click-env-conflict', {
    envId: 'shop-b',
    context: {
      envId: 'shop-a',
    },
    page: 1,
    element: 29,
  });
  expect(getResultStatus(envConflict)).toBe('failed');
  expect(getResultText(envConflict)).toContain(
    'envId conflicts with browseros_click.context.envId',
  );

  const argConflict = await clickTool?.execute('direct-click-arg-conflict', {
    envId: 'shop-a',
    page: 2,
    args: {
      page: 1,
      element: 29,
    },
  });
  expect(getResultStatus(argConflict)).toBe('failed');
  expect(getResultText(argConflict)).toContain('page conflicts with browseros_click.args.page');
});

test('compact BrowserOS native action loop guard blocks repeated identical calls', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createDefaultBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('[]');
        },
      };
    },
  })[0];

  await primeCompactGatewayNativeSchema(tool, BROWSEROS_LIST_PAGES_TOOL_NAME);

  const callParams = {
    action: 'native',
    toolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
    args: {},
  };
  const first = await tool?.execute('native-list-pages-1', callParams);
  const second = await tool?.execute('native-list-pages-2', callParams);
  const third = await tool?.execute('native-list-pages-3', callParams);
  const fourth = await tool?.execute('native-list-pages-4', callParams);

  expect(getResultStatus(first)).toBe('ok');
  expect(getResultStatus(second)).toBe('ok');
  expect(getResultStatus(third)).toBe('ok');
  expect(getResultStatus(fourth)).toBe('failed');
  expect(calls).toHaveLength(3);
  expect(fourth?.details).toMatchObject({
    action: 'native',
    nativeToolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
    loopGuard: {
      reason: 'repeated_call',
      repeatedCallCount: 3,
    },
  });
});

test('reads console logs through the readonly native tool', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const consoleLogsToolName = createBrowserOSOpenClawNamespacedToolName(
    BROWSEROS_GET_CONSOLE_LOGS_TOOL_NAME,
  );
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('Console logs for page 3 (1 entries, level >= warning):');
        },
      };
    },
  }).find((candidate) => candidate.name === consoleLogsToolName);

  const result = await tool?.execute('call-console-logs', {
    page: 3,
    level: 'warning',
    search: 'boom',
    limit: 2,
    clear: true,
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_GET_CONSOLE_LOGS_TOOL_NAME,
      args: {
        page: 3,
        level: 'warning',
        search: 'boom',
        limit: 2,
        clear: true,
      },
    },
  ]);
  expect(getResultText(result)).toBe('Console logs for page 3 (1 entries, level >= warning):');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_GET_CONSOLE_LOGS_TOOL_NAME,
  });
});

test('does not attach PageGraph evidence while the runtime flag is disabled', async () => {
  const activePageToolName = createBrowserOSOpenClawNamespacedToolName(
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  );
  const tool = createPublicBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      platform: 'pdd',
    },
    createMcpClient() {
      return {
        async callTool() {
          return makeMcpStructuredResult('Active page: 商品列表', {
            page: {
              title: '商品列表',
              url: 'https://mms.pinduoduo.com/goods/goods_list?token=secret',
            },
          });
        },
      };
    },
  }).find((candidate) => candidate.name === activePageToolName);

  const result = await tool?.execute('page-graph-flag-off', {});
  const details = isRecord(result?.details) ? result.details : {};

  expect(getResultStatus(result)).toBe('ok');
  expect(details.pageGraphEvidence).toBeUndefined();
});

test('controls RouteGraph assist through the compact browseros gateway', async () => {
  const tool = createDefaultBrowserOSOpenClawTools({
    config: {},
    now: () => new Date('2026-06-14T00:00:00.000Z'),
    sessionKey: 'route-graph-control-session',
  })[0];

  const initialResult = await tool?.execute('route-graph-status-initial', {
    action: 'routeGraph',
    args: { mode: 'status' },
  });
  const initialPayload = JSON.parse(getResultText(initialResult) ?? '{}') as Record<
    string,
    unknown
  >;

  expect(getResultStatus(initialResult)).toBe('ok');
  expect(initialPayload).toMatchObject({
    action: 'routeGraph',
    mode: 'status',
    status: 'disabled',
  });

  const enableResult = await tool?.execute('route-graph-enable', {
    action: 'routeGraph',
    args: {
      mode: 'enable',
      skillId: 'pdd-shop',
      skillDir: 'skills/pdd-shop',
      routeMapSelection: 'cloud',
    },
  });
  const enablePayload = JSON.parse(getResultText(enableResult) ?? '{}') as Record<string, unknown>;

  expect(getResultStatus(enableResult)).toBe('ok');
  expect(enablePayload).toMatchObject({
    action: 'routeGraph',
    mode: 'enable',
    status: 'enabled',
    routeGraphAssist: {
      enabled: true,
      skillId: 'pdd-shop',
      skillDir: 'skills/pdd-shop',
      graphPath: 'skills/pdd-shop/graphs/final-near-full/page-graph.json',
      routeMapSelection: 'cloud',
    },
  });

  const statusResult = await tool?.execute('route-graph-status-enabled', {
    action: 'routeGraph',
    args: { mode: 'status' },
  });
  const statusPayload = JSON.parse(getResultText(statusResult) ?? '{}') as Record<string, unknown>;
  expect(statusPayload).toMatchObject({
    status: 'enabled',
    routeGraphAssist: {
      enabled: true,
      skillDir: 'skills/pdd-shop',
      routeMapSelection: 'cloud',
    },
  });

  const disableResult = await tool?.execute('route-graph-disable', {
    action: 'routeGraph',
    args: { mode: 'disable' },
  });
  const disablePayload = JSON.parse(getResultText(disableResult) ?? '{}') as Record<
    string,
    unknown
  >;

  expect(getResultStatus(disableResult)).toBe('ok');
  expect(disablePayload).toMatchObject({
    action: 'routeGraph',
    mode: 'disable',
    status: 'disabled',
    routeGraphAssist: {
      enabled: false,
    },
  });
});

test('plans a task-level RouteGraph slice through the compact browseros gateway', async () => {
  const graphPath = path.resolve(
    'skills/pdd-shop/graphs/final-near-full/page-graph.json',
  );
  const tool = createDefaultBrowserOSOpenClawTools({
    config: {},
    now: () => new Date('2026-06-14T00:10:00.000Z'),
    sessionKey: 'route-graph-plan-session',
  })[0];

  const result = await tool?.execute('route-graph-plan-product-publish', {
    action: 'routeGraph',
    args: {
      mode: 'plan',
      skillDir: path.resolve('skills/pdd-shop'),
      graphPath,
      task: '发布一件商品，类别是家庭/个人清洁工具 > 个人洗护清洁用具 > 棉签/棉棒/棉片，定价10元，库存20个',
      currentNodeId: 'pdd.home.dashboard',
    },
  });
  const payload = JSON.parse(getResultText(result) ?? '{}') as {
    candidatePaths?: Array<{ edgeIds?: string[]; stateTransitionIds?: string[] }>;
    graphPath?: string;
    planningBrief?: {
      selectedPath?: { edgeIds?: string[]; stateTransitionIds?: string[] } | null;
    };
  };

  expect(getResultStatus(result)).toBe('ok');
  expect(payload.graphPath).toBe(graphPath);
  expect(payload.candidatePaths?.[0]?.edgeIds).toContain(
    'pdd.home.dashboard.open-product-publish-entry',
  );
  expect(payload.candidatePaths?.[0]?.stateTransitionIds).toContain(
    'pdd.product.category_select.category-path.personal-cleaning.cotton-swabs',
  );
  expect(payload.planningBrief?.selectedPath?.edgeIds).toContain(
    'pdd.home.dashboard.open-product-publish-entry',
  );
});

test('plans RouteGraph without requiring a default BrowserOS environment', async () => {
  const skillDir = path.resolve('skills/pdd-shop');
  const tool = createDefaultBrowserOSOpenClawTools({
    config: {
      environments: {
        'shop-a': {
          shopId: 'shop-a',
          mcpUrl: 'http://127.0.0.1:9201/mcp',
        },
      },
    },
    now: () => new Date('2026-06-14T00:10:00.000Z'),
    sessionKey: 'route-graph-no-default-env-session',
  })[0];

  await tool?.execute('route-graph-enable-no-default-env', {
    action: 'routeGraph',
    args: { mode: 'enable', skillDir },
  });

  const statusResult = await tool?.execute('route-graph-status-no-default-env', {
    action: 'routeGraph',
    args: { mode: 'status' },
  });
  const statusPayload = JSON.parse(getResultText(statusResult) ?? '{}') as {
    status?: string;
    routeGraphAssist?: { enabled?: boolean };
  };
  expect(getResultStatus(statusResult)).toBe('ok');
  expect(statusPayload.status).toBe('enabled');
  expect(statusPayload.routeGraphAssist?.enabled).toBe(true);

  const planResult = await tool?.execute('route-graph-plan-no-default-env', {
    action: 'routeGraph',
    args: {
      mode: 'plan',
      skillDir,
      task: '发布一件商品',
      currentNodeId: 'pdd.home.dashboard',
    },
  });
  const planPayload = JSON.parse(getResultText(planResult) ?? '{}') as {
    candidatePaths?: unknown[];
  };
  expect(getResultStatus(planResult)).toBe('ok');
  expect(planPayload.candidatePaths?.length).toBeGreaterThan(0);
});

test('session RouteGraph assist enables PageGraph evidence without environment opt-in', async () => {
  const activePageToolName = createBrowserOSOpenClawNamespacedToolName(
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  );
  const providerCalls: Array<{
    graphPath?: string;
    routeMapSelection?: string;
    skillDir?: string;
    toolName: string;
  }> = [];
  const tools = createPublicBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      platform: 'pdd',
    },
    now: () => new Date('2026-06-14T00:05:00.000Z'),
    sessionKey: 'route-graph-evidence-session',
    pageGraphEvidenceProvider(params) {
      providerCalls.push({
        toolName: params.nativeToolName,
        ...(params.evidenceConfig.skillDir === undefined
          ? {}
          : { skillDir: params.evidenceConfig.skillDir }),
        ...(params.evidenceConfig.graphPath === undefined
          ? {}
          : { graphPath: params.evidenceConfig.graphPath }),
        ...(params.evidenceConfig.routeMapSelection === undefined
          ? {}
          : { routeMapSelection: params.evidenceConfig.routeMapSelection }),
      });
      return null;
    },
    createMcpClient() {
      return {
        async callTool() {
          return makeMcpStructuredResult('Active page: 商品列表', {
            page: {
              title: '商品列表',
              url: 'https://mms.pinduoduo.com/goods/goods_list',
            },
          });
        },
      };
    },
  });
  const gatewayTool = tools.find((candidate) => candidate.name === 'browseros');
  const activePageTool = tools.find((candidate) => candidate.name === activePageToolName);

  const beforeEnable = await activePageTool?.execute('route-graph-before-enable', {});
  expect(isRecord(beforeEnable?.details) ? beforeEnable.details.pageGraphEvidence : undefined).toBe(
    undefined,
  );

  await gatewayTool?.execute('route-graph-enable-for-evidence', {
    action: 'routeGraph',
    args: { mode: 'enable', routeMapSelection: 'cloud' },
  });

  const afterEnable = await activePageTool?.execute('route-graph-after-enable', {});
  const afterDetails = isRecord(afterEnable?.details) ? afterEnable.details : {};
  const evidence = afterDetails.pageGraphEvidence as Record<string, unknown> | undefined;

  expect(getResultStatus(afterEnable)).toBe('ok');
  expect(evidence).toMatchObject({
    status: 'not_verified',
    graph: {
      graphPath: 'skills/pdd-shop/graphs/final-near-full/page-graph.json',
      graphVerified: false,
    },
  });
  expect(providerCalls).toEqual([
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      skillDir: 'skills/pdd-shop',
      graphPath: 'skills/pdd-shop/graphs/final-near-full/page-graph.json',
      routeMapSelection: 'cloud',
    },
  ]);

  await gatewayTool?.execute('route-graph-disable-for-evidence', {
    action: 'routeGraph',
    args: { mode: 'disable' },
  });
  const afterDisable = await activePageTool?.execute('route-graph-after-disable', {});
  expect(
    isRecord(afterDisable?.details) ? afterDisable.details.pageGraphEvidence : undefined,
  ).toBeUndefined();
  expect(providerCalls).toHaveLength(1);
});

test('attaches PageGraph evidence from the observe-only provider when enabled', async () => {
  const activePageToolName = createBrowserOSOpenClawNamespacedToolName(
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  );
  const providerCalls: Array<{
    nativeToolName: string;
    envId: string;
    graphPath?: string;
    routeMapSelection?: string;
    taskHint?: string;
  }> = [];
  const tool = createPublicBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      platform: 'pdd',
      shopId: 'shop-a',
      pageGraphEvidence: {
        enabled: true,
        mode: 'observe-only',
        graphPath: 'skills/pdd-shop/graphs/final-near-full/page-graph.json',
        routeMapSelection: 'cloud',
      },
    },
    now: () => new Date('2026-06-11T00:00:00.000Z'),
    pageGraphEvidenceProvider(params) {
      providerCalls.push({
        nativeToolName: params.nativeToolName,
        envId: params.envId,
        ...(params.evidenceConfig.graphPath === undefined
          ? {}
          : { graphPath: params.evidenceConfig.graphPath }),
        ...(params.evidenceConfig.routeMapSelection === undefined
          ? {}
          : { routeMapSelection: params.evidenceConfig.routeMapSelection }),
        ...(params.taskHint === undefined ? {} : { taskHint: params.taskHint }),
      });
      return {
        pageGraphEvidence: {
          schemaVersion: 1,
          status: 'verified',
          mode: 'runtime-observe',
          observationId: params.toolCallId,
          capturedAt: params.audit.timestamp,
          platform: 'pdd',
          envId: params.envId,
          shop: {
            shopId: 'shop-a',
          },
          page: {
            pageKey: 'product_manage',
            title: '商品列表',
            urlPath: '/goods/goods_list',
          },
          graph: {
            graphPath: params.evidenceConfig.graphPath ?? null,
            matchedNodeId: 'pdd.product.manage',
            matchConfidence: 1,
            routeNodeId: 'pdd.product.manage',
            routeReached: true,
            sourceReady: true,
            graphVerified: true,
            missingSourceLandmarks: [],
          },
          cache: null,
          failure: null,
          source: {
            kind: 'runtime_observe',
            nativeTools: [params.nativeToolName],
            toolCallIds: [params.toolCallId],
            model: null,
            provider: null,
            warning: null,
          },
          redaction: {
            status: 'not_needed',
          },
          warnings: [],
        },
        taskHints: [{ taskId: 'pdd.product.read_summary', confidence: 1 }],
        recoveryHints: [{ strategyId: 'refresh_then_snapshot', confidence: 0.8 }],
        cacheHints: [{ cacheKey: 'pdd:shop-a:product_manage:summary', ttlSeconds: 600 }],
        routeMap: {
          schemaVersion: 1,
          snapshotAuthority: {
            authoritative: true,
            rule: 'snapshot_over_route_map',
          },
          currentPage: {
            matchedNodeId: 'pdd.product.manage',
          },
        },
        routeMapPlanningBrief: {
          snapshotAuthority: 'snapshot_over_route_map',
          currentPage: {
            matchedNodeId: 'pdd.product.manage',
          },
        },
      };
    },
    createMcpClient() {
      return {
        async callTool() {
          return makeMcpStructuredResult('Active page: 商品列表', {
            page: {
              title: '商品列表',
              url: 'https://mms.pinduoduo.com/goods/goods_list?token=secret',
            },
          });
        },
      };
    },
  }).find((candidate) => candidate.name === activePageToolName);

  const result = await tool?.execute('page-graph-provider-success', {});
  const details = isRecord(result?.details) ? result.details : {};
  const evidence = details.pageGraphEvidence as Record<string, unknown> | undefined;

  expect(getResultText(result)).toBe('Active page: 商品列表');
  await expectValidPageGraphEvidence(evidence);
  expect(evidence).toMatchObject({
    status: 'verified',
    mode: 'runtime-observe',
    page: {
      urlPath: '/goods/goods_list',
    },
    graph: {
      matchedNodeId: 'pdd.product.manage',
      graphVerified: true,
    },
  });
  expect(details.taskHints).toEqual([{ taskId: 'pdd.product.read_summary', confidence: 1 }]);
  expect(details.recoveryHints).toEqual([{ strategyId: 'refresh_then_snapshot', confidence: 0.8 }]);
  expect(details.cacheHints).toEqual([
    { cacheKey: 'pdd:shop-a:product_manage:summary', ttlSeconds: 600 },
  ]);
  expect(details.routeMap).toEqual({
    schemaVersion: 1,
    snapshotAuthority: {
      authoritative: true,
      rule: 'snapshot_over_route_map',
    },
    currentPage: {
      matchedNodeId: 'pdd.product.manage',
    },
  });
  expect(details.routeMapPlanningBrief).toEqual({
    snapshotAuthority: 'snapshot_over_route_map',
    currentPage: {
      matchedNodeId: 'pdd.product.manage',
    },
  });
  expect(providerCalls).toEqual([
    {
      nativeToolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      envId: 'browseros',
      graphPath: 'skills/pdd-shop/graphs/final-near-full/page-graph.json',
      routeMapSelection: 'cloud',
    },
  ]);
});

test('passes the user task text to the PageGraph evidence provider', async () => {
  const activePageToolName = createBrowserOSOpenClawNamespacedToolName(
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  );
  const taskHints: Array<string | undefined> = [];
  const tool = createPublicBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      platform: 'pdd',
      pageGraphEvidence: {
        enabled: true,
        mode: 'observe-only',
        graphPath: 'skills/pdd-shop/graphs/final-near-full/page-graph.json',
        routeMapSelection: 'cloud',
      },
    },
    openClawContext: {
      messages: [
        { role: 'system', content: '保持浏览器任务执行。' },
        {
          role: 'user',
          content: [
            { type: 'text', text: '请帮我提取机会商品中' },
            { type: 'text', text: '消费者热搜商品中的前三名商品的信息' },
          ],
        },
      ],
    },
    pageGraphEvidenceProvider(params) {
      taskHints.push(params.taskHint);
      return null;
    },
    createMcpClient() {
      return {
        async callTool() {
          return makeMcpStructuredResult('Active page: 商品列表', {
            page: {
              title: '商品列表',
              url: 'https://mms.pinduoduo.com/goods/goods_list',
            },
          });
        },
      };
    },
  }).find((candidate) => candidate.name === activePageToolName);

  await tool?.execute('page-graph-task-hint', {});

  expect(taskHints).toEqual(['请帮我提取机会商品中 消费者热搜商品中的前三名商品的信息']);
});

test('passes recent active page context to PageGraph evidence provider for snapshots', async () => {
  const activePageToolName = createBrowserOSOpenClawNamespacedToolName(
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
  );
  const snapshotToolName = createBrowserOSOpenClawNamespacedToolName(
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  );
  const providerCalls: Array<{
    nativeToolName: string;
    activePageUrl?: string;
    activePageToolCallId?: string;
  }> = [];
  const tools = createPublicBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      platform: 'pdd',
      shopId: 'shop-a',
      pageGraphEvidence: {
        enabled: true,
        mode: 'observe-only',
        skillId: 'pdd-shop',
        graphPath: 'skills/pdd-shop/graphs/final-near-full/page-graph.json',
      },
    },
    now: () => new Date('2026-06-11T01:00:00.000Z'),
    pageGraphEvidenceProvider(params) {
      const activeStructured = params.activePage?.result.structuredContent;
      const activePage =
        isRecord(activeStructured) && isRecord(activeStructured.page)
          ? activeStructured.page
          : undefined;
      providerCalls.push({
        nativeToolName: params.nativeToolName,
        ...(typeof activePage?.url === 'string' ? { activePageUrl: activePage.url } : {}),
        ...(params.activePage?.toolCallId === undefined
          ? {}
          : { activePageToolCallId: params.activePage.toolCallId }),
      });

      if (params.nativeToolName !== BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME) {
        return null;
      }

      return {
        pageGraphEvidence: {
          schemaVersion: 1,
          status: 'verified',
          mode: 'runtime-observe',
          observationId: params.toolCallId,
          capturedAt: params.audit.timestamp,
          platform: 'pdd',
          envId: params.envId,
          shop: {
            shopId: 'shop-a',
          },
          page: {
            pageKey: 'product_manage',
            title: typeof activePage?.title === 'string' ? activePage.title : '',
            urlPath: '/goods/goods_list',
          },
          graph: {
            graphPath: params.evidenceConfig.graphPath ?? null,
            matchedNodeId: 'pdd.product.manage',
            matchConfidence: 1,
            routeNodeId: 'pdd.product.manage',
            routeReached: true,
            sourceReady: true,
            graphVerified: true,
            missingSourceLandmarks: [],
          },
          cache: null,
          failure: null,
          source: {
            kind: 'runtime_observe',
            nativeTools: [params.nativeToolName],
            toolCallIds: [params.toolCallId],
            model: null,
            provider: null,
            warning: null,
          },
          redaction: {
            status: 'not_needed',
          },
          warnings: [],
        },
      };
    },
    createMcpClient() {
      return {
        async callTool(toolName) {
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpStructuredResult('Active page: 商品列表', {
              page: {
                pageId: 8,
                title: '商品列表',
                url: 'https://mms.pinduoduo.com/goods/goods_list?token=secret#frag',
              },
            });
          }

          return makeMcpStructuredResult('Snapshot text', {
            snapshot: {
              text: '[1] heading "商品列表"',
              lines: ['[1] heading "商品列表"'],
              truncated: false,
            },
          });
        },
      };
    },
  });
  const activeTool = tools.find((candidate) => candidate.name === activePageToolName);
  const snapshotTool = tools.find((candidate) => candidate.name === snapshotToolName);

  await activeTool?.execute('page-graph-active-context-active', {});
  const result = await snapshotTool?.execute('page-graph-active-context-snapshot', {
    page: 8,
  });
  const details = isRecord(result?.details) ? result.details : {};
  const evidence = details.pageGraphEvidence as Record<string, unknown> | undefined;

  await expectValidPageGraphEvidence(evidence);
  expect(evidence?.status).toBe('verified');
  expect(providerCalls).toEqual([
    {
      nativeToolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      activePageUrl: 'https://mms.pinduoduo.com/goods/goods_list',
      activePageToolCallId: 'page-graph-active-context-active',
    },
    {
      nativeToolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      activePageUrl: 'https://mms.pinduoduo.com/goods/goods_list',
      activePageToolCallId: 'page-graph-active-context-active',
    },
  ]);
  expect(JSON.stringify(providerCalls)).not.toContain('token=secret');
});

test('fails open when PageGraph evidence provider fails', async () => {
  const snapshotToolName = createBrowserOSOpenClawNamespacedToolName(
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  );
  const tool = createPublicBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      platform: 'pdd',
      pageGraphEvidence: {
        enabled: true,
        mode: 'observe-only',
        graphPath: 'skills/pdd-shop/graphs/final-near-full/page-graph.json',
      },
    },
    pageGraphEvidenceProvider() {
      throw new Error('sidecar unavailable');
    },
    createMcpClient() {
      return {
        async callTool() {
          return makeMcpResult('Snapshot text with SECRET_ORDER_123');
        },
      };
    },
  }).find((candidate) => candidate.name === snapshotToolName);

  const result = await tool?.execute('page-graph-provider-fail-open', { page: 1 });
  const details = isRecord(result?.details) ? result.details : {};
  const evidence = details.pageGraphEvidence as Record<string, unknown> | undefined;

  expect(getResultStatus(result)).toBe('ok');
  expect(getResultText(result)).toBe('Snapshot text with SECRET_ORDER_123');
  await expectValidPageGraphEvidence(evidence);
  expect(evidence).toMatchObject({
    schemaVersion: 1,
    status: 'not_verified',
    mode: 'runtime-observe',
    graph: {
      graphPath: 'skills/pdd-shop/graphs/final-near-full/page-graph.json',
      graphVerified: false,
    },
    source: {
      warning: 'page_graph_evidence_provider_failed: sidecar unavailable',
    },
  });
  expect(JSON.stringify(evidence)).not.toContain('SECRET_ORDER_123');
});

test('types at coordinates through the interactive native tool when allowlisted', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const typeAtToolName = createBrowserOSOpenClawNamespacedToolName(BROWSEROS_TYPE_AT_TOOL_NAME);
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_TYPE_AT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('Typed 5 chars at (120, 240)');
        },
      };
    },
  }).find((candidate) => candidate.name === typeAtToolName);

  const result = await tool?.execute('call-type-at', {
    page: 8,
    x: 120,
    y: 240,
    text: 'hello',
    clear: true,
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_TYPE_AT_TOOL_NAME,
      args: {
        page: 8,
        x: 120,
        y: 240,
        text: 'hello',
        clear: true,
      },
    },
  ]);
  expect(getResultText(result)).toBe('Typed 5 chars at (120, 240)');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_TYPE_AT_TOOL_NAME,
  });
});

test('blocks coordinate input tools until allowlisted', async () => {
  const typeAtToolName = createBrowserOSOpenClawNamespacedToolName(BROWSEROS_TYPE_AT_TOOL_NAME);
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
    },
    createMcpClient() {
      throw new Error('type_at should fail before MCP');
    },
  }).find((candidate) => candidate.name === typeAtToolName);

  const result = await tool?.execute('call-type-at-blocked', {
    page: 8,
    x: 120,
    y: 240,
    text: 'hello',
  });

  expect(getResultText(result)).toContain('not allowed');
  expect(result?.details).toMatchObject({
    status: 'failed',
    toolName: BROWSEROS_TYPE_AT_TOOL_NAME,
  });
});

test('checks BrowserOS environment status through readonly native probes', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      shopId: 'shop-a',
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult(
            toolName === BROWSEROS_LIST_PAGES_TOOL_NAME
              ? '{"pages":[{"page":1}]}'
              : '{"page":1,"url":"https://example.test"}',
          );
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_STATUS_TOOL_NAME);

  const result = await tool?.execute('call-status', {
    shopId: 'shop-a',
  });

  expect(calls).toEqual([
    { toolName: BROWSEROS_LIST_PAGES_TOOL_NAME, args: {} },
    { toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME, args: {} },
  ]);
  expect(getResultText(result)).toBe('BrowserOS environment status ok.');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_STATUS_TOOL_NAME,
    nativeToolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    derivedFrom: [BROWSEROS_LIST_PAGES_TOOL_NAME, BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME],
    nativeResults: [
      {
        step: 'list-pages',
        toolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
        status: 'ok',
      },
      {
        step: 'active-page',
        toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
        status: 'ok',
      },
    ],
  });
});

test('starts a managed BrowserOS lifecycle endpoint without explicit mcpUrl', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const healthCalls: string[] = [];
  const startCalls: Array<{
    envId: string;
    command: string;
    args: readonly string[];
    serverPort?: number;
  }> = [];
  const clientUrls: string[] = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          shopId: 'shop-a',
          lifecycle: {
            serverPort: 9203,
            startCommand: 'browseros_server',
            startArgs: ['--server-port=9203'],
            startupTimeoutMs: 1000,
            healthCheckIntervalMs: 1,
          },
          allowlist: [BROWSEROS_LIST_PAGES_TOOL_NAME],
        },
      },
    },
    async probeLifecycleHealth(healthUrl) {
      healthCalls.push(healthUrl);
      return healthCalls.length === 1 ? { ok: false, error: 'down' } : { ok: true, status: 200 };
    },
    async startLifecycle(params) {
      startCalls.push({
        envId: params.envId,
        command: params.command,
        args: [...params.args],
        ...(params.config.lifecycle?.serverPort === undefined
          ? {}
          : { serverPort: params.config.lifecycle.serverPort }),
      });
      return { started: true, pid: 1234 };
    },
    createMcpClient(serverUrl, config) {
      clientUrls.push(serverUrl);
      expect(config.mcpUrl).toBe('http://127.0.0.1:9203/mcp');
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('{"pages":[{"page":1}]}');
        },
      };
    },
  }).find(
    (candidate) =>
      candidate.name === createBrowserOSOpenClawNamespacedToolName(BROWSEROS_LIST_PAGES_TOOL_NAME),
  );

  const result = await tool?.execute('call-managed-lifecycle', {
    envId: 'shop-a',
  });

  expect(healthCalls).toEqual(['http://127.0.0.1:9203/health', 'http://127.0.0.1:9203/health']);
  expect(startCalls).toEqual([
    {
      envId: 'shop-a',
      command: 'browseros_server',
      args: ['--server-port=9203'],
      serverPort: 9203,
    },
  ]);
  expect(clientUrls).toEqual(['http://127.0.0.1:9203/mcp']);
  expect(calls).toEqual([{ toolName: BROWSEROS_LIST_PAGES_TOOL_NAME, args: {} }]);
  expect(getResultText(result)).toBe('{"pages":[{"page":1}]}');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
    envId: 'shop-a',
    mcpUrl: 'http://127.0.0.1:9203/mcp',
    lifecycle: {
      managed: true,
      state: 'started',
      started: true,
      pid: 1234,
      healthUrl: 'http://127.0.0.1:9203/health',
    },
  });
});

test('native calls by platform selector require exact envId in final architecture', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const clientUrls: string[] = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      defaultEnvId: 'shop-a',
      environments: {
        'shop-a': {
          platform: 'tiktok',
          lifecycle: {
            serverPort: 9203,
            enabled: false,
          },
          allowlist: [BROWSEROS_LIST_PAGES_TOOL_NAME],
        },
        'pdd-main': {
          platform: 'pinduoduo',
          loginUrl: 'https://mms.pinduoduo.com/login',
          homeUrl: 'https://mms.pinduoduo.com/home',
          loginState: {
            status: 'ready',
            lastVerifiedAt: '2026-06-05T00:00:00.000Z',
          },
          lifecycle: {
            serverPort: 9204,
            enabled: false,
          },
          allowlist: [BROWSEROS_LIST_PAGES_TOOL_NAME],
        },
      },
    },
    createMcpClient(serverUrl) {
      clientUrls.push(serverUrl);
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('{"pages":[]}');
        },
      };
    },
  }).find(
    (candidate) =>
      candidate.name === createBrowserOSOpenClawNamespacedToolName(BROWSEROS_LIST_PAGES_TOOL_NAME),
  );

  const result = await tool?.execute('call-platform-routed-shop', {
    platform: 'pinduoduo',
  });

  expect(getResultStatus(result)).toBe('failed');
  expect(clientUrls).toEqual([]);
  expect(calls).toEqual([]);
  expect(getResultText(result)).toContain('BrowserOS shop selection is required');
  expect(result?.details).toMatchObject({
    selectionRequired: true,
    selectionStatus: 'selection_required',
    reason: 'missing_exact_context_env_id',
  });
});

test('reports missing BrowserOS endpoint before lifecycle start or MCP calls', async () => {
  let startCalled = false;
  let mcpClientCreated = false;
  const tool = createBrowserOSOpenClawTools({
    config: {
      lifecycle: {
        startCommand: 'browseros_server',
      },
    },
    async startLifecycle() {
      startCalled = true;
      return { started: true };
    },
    createMcpClient() {
      mcpClientCreated = true;
      throw new Error('MCP client should not be created without an endpoint');
    },
  }).find(
    (candidate) =>
      candidate.name === createBrowserOSOpenClawNamespacedToolName(BROWSEROS_LIST_PAGES_TOOL_NAME),
  );

  const result = await tool?.execute('call-missing-managed-endpoint', {});

  expect(startCalled).toBe(false);
  expect(mcpClientCreated).toBe(false);
  expect(getResultText(result)).toContain('missing a BrowserOS endpoint');
  expect(result?.details).toMatchObject({
    status: 'failed',
    toolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
    envId: 'browseros',
    configPath: 'plugins.entries.browseros.config',
  });
});

test('reports the failing status probe when readonly allowlist is incomplete', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_LIST_PAGES_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('{"pages":[]}');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_STATUS_TOOL_NAME);

  const result = await tool?.execute('call-status-blocked', {});

  expect(calls).toEqual([{ toolName: BROWSEROS_LIST_PAGES_TOOL_NAME, args: {} }]);
  expect(getResultText(result)).toContain('not allowed');
  expect(result?.details).toMatchObject({
    status: 'failed',
    toolName: BROWSEROS_OPENCLAW_STATUS_TOOL_NAME,
    nativeToolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    nativeResults: [
      {
        step: 'list-pages',
        toolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
        status: 'ok',
      },
      {
        step: 'active-page',
        toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
        status: 'failed',
      },
    ],
  });
});

test('reads unified page context through readonly native probes', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME, BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpResult('Active page 7: https://example.test/products');
          }
          return makeMcpResult('Products snapshot text that should be truncated');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME);

  const result = await tool?.execute('call-page-context', {
    page: 7,
    maxSnapshotChars: 16,
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: {
        page: 7,
      },
    },
  ]);
  const contextPayload = JSON.parse(getResultText(result) ?? '{}') as {
    status?: string;
    activePage?: { text?: string };
    snapshot?: { text?: string; truncated?: boolean };
  };
  expect(contextPayload).toMatchObject({
    status: 'ok',
    activePage: {
      text: 'Active page 7: https://example.test/products',
    },
    snapshot: {
      text: 'Products snapsho',
      truncated: true,
    },
  });
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
    derivedFrom: [BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME, BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    page: 7,
    includeSnapshot: true,
    maxSnapshotChars: 16,
  });
});

test('blocks page context snapshot until take_snapshot is allowlisted', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('Active page 7');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME);

  const result = await tool?.execute('call-page-context-blocked', {
    page: 7,
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
  ]);
  expect(getResultText(result)).toContain('not allowed');
  expect(result?.details).toMatchObject({
    status: 'failed',
    toolName: BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
    nativeResults: [
      {
        step: 'active-page',
        toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
        status: 'ok',
      },
      {
        step: 'snapshot',
        toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
        status: 'failed',
      },
    ],
  });
});

test('runs page navigation derived tools through fixed evaluate_script commands', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tools = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('navigation ok');
        },
      };
    },
  });

  const reloadResult = await tools
    .find((candidate) => candidate.name === BROWSEROS_OPENCLAW_RELOAD_PAGE_TOOL_NAME)
    ?.execute('call-reload', {
      page: 4,
    });
  const backResult = await tools
    .find((candidate) => candidate.name === BROWSEROS_OPENCLAW_GO_BACK_TOOL_NAME)
    ?.execute('call-back', {});
  const forwardResult = await tools
    .find((candidate) => candidate.name === BROWSEROS_OPENCLAW_GO_FORWARD_TOOL_NAME)
    ?.execute('call-forward', {
      page: 5,
    });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
      args: {
        page: 4,
        script: 'window.location.reload();',
      },
    },
    {
      toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
      args: {
        script: 'window.history.back();',
      },
    },
    {
      toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
      args: {
        page: 5,
        script: 'window.history.forward();',
      },
    },
  ]);
  expect(getResultText(reloadResult)).toBe('BrowserOS page reload requested.');
  expect(getResultText(backResult)).toBe('BrowserOS page back navigation requested.');
  expect(getResultText(forwardResult)).toBe('BrowserOS page forward navigation requested.');
  expect(forwardResult?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_GO_FORWARD_TOOL_NAME,
    nativeToolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    derivedFrom: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
    elementReferencePolicy: {
      status: 'stale-after-navigation',
      recovery: BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
    },
  });
});

test('uses active page id for page context snapshot when page is omitted', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME, BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpResult(
              'Active page: 7 (tab 70)\n商品列表\nhttps://example.test/products',
            );
          }
          return makeMcpResult('Products snapshot text');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME);

  const result = await tool?.execute('call-page-context-active-snapshot', {
    includeSnapshot: true,
    maxSnapshotChars: 8,
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: {
        page: 7,
      },
    },
  ]);
  const contextPayload = JSON.parse(getResultText(result) ?? '{}') as {
    snapshot?: { text?: string; truncated?: boolean };
  };
  expect(contextPayload.snapshot).toMatchObject({
    text: 'Products',
    truncated: true,
  });
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
    nativeToolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  });
});

test('waits for snapshot text through native take_snapshot', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const snapshots = ['loading page', 'ready cart'];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult(snapshots.shift() ?? 'ready cart');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_WAIT_TOOL_NAME);

  const result = await tool?.execute('call-wait-text', {
    page: 2,
    text: 'cart',
    intervalMs: 1,
    timeoutMs: 1000,
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: { page: 2 },
    },
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: { page: 2 },
    },
  ]);
  expect(getResultText(result)).toBe('BrowserOS wait matched after 2 observation(s).');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_WAIT_TOOL_NAME,
    nativeToolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    derivedFrom: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    attempts: 2,
    page: 2,
    text: 'cart',
  });
});

test('types into an element through focus clear fill and submit steps', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [
        BROWSEROS_FOCUS_TOOL_NAME,
        BROWSEROS_CLEAR_TOOL_NAME,
        BROWSEROS_FILL_TOOL_NAME,
        BROWSEROS_PRESS_KEY_TOOL_NAME,
      ],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult(`${toolName} ok`);
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_TYPE_TOOL_NAME);

  const result = await tool?.execute('call-type', {
    page: 4,
    element: 12,
    text: 'sku-1',
    clear: true,
    submit: true,
    submitKey: 'Enter',
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_FOCUS_TOOL_NAME,
      args: { page: 4, element: 12 },
    },
    {
      toolName: BROWSEROS_CLEAR_TOOL_NAME,
      args: { page: 4, element: 12 },
    },
    {
      toolName: BROWSEROS_FILL_TOOL_NAME,
      args: { page: 4, element: 12, text: 'sku-1', clear: false },
    },
    {
      toolName: BROWSEROS_PRESS_KEY_TOOL_NAME,
      args: { page: 4, key: 'Enter' },
    },
  ]);
  expect(getResultText(result)).toBe('BrowserOS typed 5 character(s) into [12] and pressed Enter.');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
    nativeToolName: BROWSEROS_PRESS_KEY_TOOL_NAME,
    derivedFrom: [
      BROWSEROS_FOCUS_TOOL_NAME,
      BROWSEROS_CLEAR_TOOL_NAME,
      BROWSEROS_FILL_TOOL_NAME,
      BROWSEROS_PRESS_KEY_TOOL_NAME,
    ],
    page: 4,
    element: 12,
    textLength: 5,
    clear: true,
    submit: true,
    submitKey: 'Enter',
  });
});

test('reuses the active page for derived typing when page is omitted', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [
        BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
        BROWSEROS_FOCUS_TOOL_NAME,
        BROWSEROS_FILL_TOOL_NAME,
        BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      ],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpResult('Active page 9: https://example.test/edit');
          }
          if (toolName === BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME) {
            return makeMcpResult('Updated SKU value visible');
          }
          return makeMcpResult(`${toolName} ok`);
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_TYPE_TOOL_NAME);

  const result = await tool?.execute('call-type-active-page', {
    element: 12,
    text: 'sku-9',
    clear: false,
    postActionContext: {
      maxSnapshotChars: 8,
    },
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
    {
      toolName: BROWSEROS_FOCUS_TOOL_NAME,
      args: { page: 9, element: 12 },
    },
    {
      toolName: BROWSEROS_FILL_TOOL_NAME,
      args: { page: 9, element: 12, text: 'sku-9', clear: false },
    },
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: { page: 9 },
    },
  ]);
  expect(getResultText(result)).toBe('BrowserOS typed 5 character(s) into [12].');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
    page: 9,
    element: 12,
    activePageReuse: {
      status: 'ok',
    },
    postActionContext: {
      status: 'ok',
      payload: {
        snapshot: {
          text: 'Updated ',
          truncated: true,
        },
      },
    },
  });
});

test('attaches post-action context to namespaced native interaction tools', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const clickToolName = createBrowserOSOpenClawNamespacedToolName('click');
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: ['click', BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME, BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpResult('Active page 4: https://example.test/products');
          }
          if (toolName === BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME) {
            return makeMcpResult('Post click product editor snapshot');
          }
          return makeMcpResult('Clicked element 22');
        },
      };
    },
  }).find((candidate) => candidate.name === clickToolName);

  const result = await tool?.execute('call-click-context', {
    page: 4,
    element: 22,
    postActionContext: true,
  });

  expect(calls).toEqual([
    {
      toolName: 'click',
      args: { page: 4, element: 22, button: 'left', clickCount: 1 },
    },
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
  ]);
  expect(getResultText(result)).toBe('Clicked element 22');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: 'click',
    postActionContext: {
      status: 'ok',
      payload: {
        activePage: {
          text: 'Active page 4: https://example.test/products',
        },
        snapshot: null,
      },
      result: {
        includeSnapshot: false,
        maxSnapshotChars: 0,
      },
    },
  });
});

test('verifies expected route after a native click without taking a snapshot', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const clickToolName = createBrowserOSOpenClawNamespacedToolName('click');
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: ['click', BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME, BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpResult(
              'Active page: 88 (tab 1990488484)\n机会商品\nhttps://mms.pinduoduo.com/goods/goods_list/chance?msfrom=mms_sidenav',
            );
          }
          if (toolName === BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME) {
            return makeMcpResult('unexpected snapshot');
          }
          return makeMcpResult('Clicked [2065796]');
        },
      };
    },
  }).find((candidate) => candidate.name === clickToolName);

  const result = await tool?.execute('call-click-expected-route', {
    page: 81,
    element: 2065796,
    postActionContext: {
      expectedRoute: {
        urlPattern: '/goods/goods_list/chance',
        titleHint: '机会商品',
      },
    },
  });

  expect(calls).toEqual([
    {
      toolName: 'click',
      args: { page: 81, element: 2065796, button: 'left', clickCount: 1 },
    },
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
  ]);
  expect(getResultText(result)).toBe('Clicked [2065796]');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: 'click',
    postActionContext: {
      status: 'ok',
      payload: {
        activePage: {
          text: expect.stringContaining('机会商品'),
        },
        snapshot: null,
      },
      result: {
        includeSnapshot: false,
        maxSnapshotChars: 0,
        page: 88,
      },
      expectedRoute: {
        matched: true,
        url: 'https://mms.pinduoduo.com/goods/goods_list/chance?msfrom=mms_sidenav',
        title: '机会商品',
        expectedUrlPattern: '/goods/goods_list/chance',
        urlMatched: true,
        expectedTitleHint: '机会商品',
        titleMatched: true,
      },
    },
  });
});

test('treats expected route URL match as decisive when title is generic', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const clickToolName = createBrowserOSOpenClawNamespacedToolName('click');
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: ['click', BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME, BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpResult(
              'Active page: 88 (tab 1990488484)\n拼多多 商家后台\nhttps://mms.pinduoduo.com/goods/goods_list/chance?msfrom=mms_sidenav',
            );
          }
          if (toolName === BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME) {
            return makeMcpResult('unexpected snapshot');
          }
          return makeMcpResult('Clicked [2065796]');
        },
      };
    },
  }).find((candidate) => candidate.name === clickToolName);

  const result = await tool?.execute('call-click-expected-route-generic-title', {
    page: 81,
    element: 2065796,
    postActionContext: {
      expectedRoute: {
        urlPattern: '/goods/goods_list/chance',
        titleHint: '机会商品',
      },
    },
  });

  expect(calls).toEqual([
    {
      toolName: 'click',
      args: { page: 81, element: 2065796, button: 'left', clickCount: 1 },
    },
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
  ]);
  expect(result?.details).toMatchObject({
    postActionContext: {
      expectedRoute: {
        matched: true,
        urlMatched: true,
        titleMatched: false,
        title: '拼多多 商家后台',
      },
    },
  });
});

test('keeps expected route URL mismatch decisive even when title matches', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const clickToolName = createBrowserOSOpenClawNamespacedToolName('click');
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: ['click', BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME, BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpResult(
              'Active page: 88 (tab 1990488484)\n机会商品\nhttps://mms.pinduoduo.com/home/?msfrom=mms_sidenav',
            );
          }
          if (toolName === BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME) {
            return makeMcpResult('unexpected snapshot');
          }
          return makeMcpResult('Clicked [2065796]');
        },
      };
    },
  }).find((candidate) => candidate.name === clickToolName);

  const result = await tool?.execute('call-click-expected-route-url-mismatch', {
    page: 81,
    element: 2065796,
    postActionContext: {
      expectedRoute: {
        urlPattern: '/goods/goods_list/chance',
        titleHint: '机会商品',
      },
    },
  });

  expect(calls).toEqual([
    {
      toolName: 'click',
      args: { page: 81, element: 2065796, button: 'left', clickCount: 1 },
    },
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
  ]);
  expect(result?.details).toMatchObject({
    postActionContext: {
      expectedRoute: {
        matched: false,
        urlMatched: false,
        titleMatched: true,
        title: '机会商品',
      },
    },
  });
});

test('verifies expected route against the requested page when active page differs', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const clickToolName = createBrowserOSOpenClawNamespacedToolName('click');
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [
        'click',
        BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
        BROWSEROS_LIST_PAGES_TOOL_NAME,
        BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      ],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpResult(
              'Active page: 90 (tab 1990488486)\n首页\nhttps://mms.pinduoduo.com/home/?msfrom=mms_sidenav',
            );
          }
          if (toolName === BROWSEROS_LIST_PAGES_TOOL_NAME) {
            return makeMcpStructuredResult(
              [
                '81. 机会商品 (tab 1990488477)',
                '   https://mms.pinduoduo.com/goods/goods_list/chance',
                '',
                '90. 首页 (tab 1990488486)',
                '   https://mms.pinduoduo.com/home/?msfrom=mms_sidenav',
              ].join('\n'),
              {
                pages: [
                  {
                    pageId: 81,
                    title: '机会商品',
                    url: 'https://mms.pinduoduo.com/goods/goods_list/chance',
                  },
                  {
                    pageId: 90,
                    title: '首页',
                    url: 'https://mms.pinduoduo.com/home/?msfrom=mms_sidenav',
                  },
                ],
              },
            );
          }
          if (toolName === BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME) {
            return makeMcpResult('unexpected snapshot');
          }
          return makeMcpResult('Clicked [2065796]');
        },
      };
    },
  }).find((candidate) => candidate.name === clickToolName);

  const result = await tool?.execute('call-click-requested-page-expected-route', {
    page: 81,
    element: 2065796,
    postActionContext: {
      expectedRoute: {
        urlPattern: '/goods/goods_list/chance',
        titleHint: '机会商品',
      },
    },
  });

  expect(calls).toEqual([
    {
      toolName: 'click',
      args: { page: 81, element: 2065796, button: 'left', clickCount: 1 },
    },
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
    {
      toolName: BROWSEROS_LIST_PAGES_TOOL_NAME,
      args: {},
    },
  ]);
  expect(getResultText(result)).toBe('Clicked [2065796]');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: 'click',
    postActionContext: {
      status: 'ok',
      payload: {
        activePage: {
          text: expect.stringContaining('首页'),
        },
        snapshot: null,
      },
      result: {
        includeSnapshot: false,
        maxSnapshotChars: 0,
        page: 90,
      },
      expectedRoute: {
        matched: true,
        verificationSource: 'requested_page',
        checkedPage: 81,
        url: 'https://mms.pinduoduo.com/goods/goods_list/chance',
        title: '机会商品',
        expectedUrlPattern: '/goods/goods_list/chance',
        urlMatched: true,
        expectedTitleHint: '机会商品',
        titleMatched: true,
        activePage: {
          page: 90,
          matched: false,
          url: 'https://mms.pinduoduo.com/home/?msfrom=mms_sidenav',
          title: '首页',
        },
      },
    },
  });
});

test('hardens high-priority native tool schemas and normalizes upload path aliases', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tools = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [
        BROWSEROS_UPLOAD_FILE_TOOL_NAME,
        BROWSEROS_NAVIGATE_PAGE_TOOL_NAME,
        BROWSEROS_NEW_PAGE_TOOL_NAME,
      ],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult(`${toolName} ok`);
        },
      };
    },
  });
  const uploadTool = tools.find(
    (candidate) =>
      candidate.name === createBrowserOSOpenClawNamespacedToolName(BROWSEROS_UPLOAD_FILE_TOOL_NAME),
  );
  const navigateTool = tools.find(
    (candidate) =>
      candidate.name ===
      createBrowserOSOpenClawNamespacedToolName(BROWSEROS_NAVIGATE_PAGE_TOOL_NAME),
  );
  const newPageTool = tools.find(
    (candidate) =>
      candidate.name === createBrowserOSOpenClawNamespacedToolName(BROWSEROS_NEW_PAGE_TOOL_NAME),
  );
  const consoleLogsTool = tools.find(
    (candidate) =>
      candidate.name ===
      createBrowserOSOpenClawNamespacedToolName(BROWSEROS_GET_CONSOLE_LOGS_TOOL_NAME),
  );

  expect(uploadTool?.parameters).toMatchObject({
    additionalProperties: false,
    properties: {
      context: {
        type: 'object',
      },
      args: {
        type: 'object',
      },
      backendNodeId: {
        type: 'number',
      },
      selector: {
        type: 'string',
      },
      element: {
        type: 'number',
      },
      files: {
        type: 'array',
      },
      path: {
        type: 'string',
      },
    },
    anyOf: [
      {
        required: ['page'],
      },
      {
        required: ['args'],
      },
    ],
  });
  expect(navigateTool?.parameters).toMatchObject({
    additionalProperties: false,
    properties: {
      action: {
        enum: ['url', 'back', 'forward', 'reload'],
      },
    },
    anyOf: [
      {
        required: ['page'],
      },
      {
        required: ['args'],
      },
    ],
  });
  expect(newPageTool?.parameters).toMatchObject({
    additionalProperties: false,
    anyOf: [
      {
        required: ['url'],
      },
      {
        required: ['args'],
      },
    ],
  });
  expect(
    Object.keys(
      (consoleLogsTool?.parameters as { properties?: Record<string, unknown> }).properties ?? {},
    ),
  ).toEqual([
    'envId',
    'platform',
    'shopId',
    'accountId',
    'proxyId',
    'context',
    'shopConfirmationId',
    'postActionContext',
    'args',
  ]);
  expect(consoleLogsTool?.parameters).toMatchObject({
    additionalProperties: true,
    properties: {
      envId: { type: 'string' },
      postActionContext: {
        oneOf: [{ type: 'boolean' }, { type: 'object', additionalProperties: true }],
      },
    },
  });

  const result = await uploadTool?.execute('call-upload-path-alias', {
    page: 7,
    element: 44,
    path: 'C:/tmp/product-main.png',
  });

  expect(getResultStatus(result)).toBe('ok');
  expect(calls).toEqual([
    {
      toolName: BROWSEROS_UPLOAD_FILE_TOOL_NAME,
      args: {
        page: 7,
        element: 44,
        files: ['C:/tmp/product-main.png'],
      },
    },
  ]);
});

test('normalizes upload_file backendNodeId and rejects search_dom nodeId', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tools = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_UPLOAD_FILE_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult(`${toolName} ok`);
        },
      };
    },
  });
  const uploadTool = tools.find(
    (candidate) =>
      candidate.name === createBrowserOSOpenClawNamespacedToolName(BROWSEROS_UPLOAD_FILE_TOOL_NAME),
  );

  const backendNodeResult = await uploadTool?.execute('call-upload-backend-node', {
    page: 7,
    backendNodeId: 8329,
    path: 'C:/tmp/product-main.png',
  });
  const nodeIdResult = await uploadTool?.execute('call-upload-node-id', {
    page: 7,
    nodeId: 96,
    path: 'C:/tmp/product-main.png',
  });

  expect(getResultStatus(backendNodeResult)).toBe('ok');
  expect(getResultStatus(nodeIdResult)).toBe('failed');
  expect(getResultText(nodeIdResult)).toContain('backendNodeId');
  expect(getResultText(nodeIdResult)).toContain('nodeId');
  expect(calls).toEqual([
    {
      toolName: BROWSEROS_UPLOAD_FILE_TOOL_NAME,
      args: {
        page: 7,
        element: 8329,
        files: ['C:/tmp/product-main.png'],
      },
    },
  ]);
});

test('resolves upload_file selector to a file input backendNodeId before upload', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tools = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_UPLOAD_FILE_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === 'search_dom') {
            return makeMcpStructuredResult('Found 1 matching element', {
              query: 'input[type=file]',
              totalCount: 1,
              shownCount: 1,
              results: [
                {
                  tag: 'input',
                  nodeId: 96,
                  backendNodeId: 8329,
                  attributes: {
                    id: 'detail_img_localfile_upload',
                    type: 'file',
                  },
                },
              ],
            });
          }
          return makeMcpResult('Uploaded file');
        },
      };
    },
  });
  const uploadTool = tools.find(
    (candidate) =>
      candidate.name === createBrowserOSOpenClawNamespacedToolName(BROWSEROS_UPLOAD_FILE_TOOL_NAME),
  );

  const result = await uploadTool?.execute('call-upload-selector', {
    page: 7,
    selector: 'input[type=file]',
    path: 'C:/tmp/product-main.png',
  });

  expect(getResultStatus(result)).toBe('ok');
  expect(calls).toEqual([
    {
      toolName: 'search_dom',
      args: {
        page: 7,
        query: 'input[type=file]',
        limit: 25,
      },
    },
    {
      toolName: BROWSEROS_UPLOAD_FILE_TOOL_NAME,
      args: {
        page: 7,
        element: 8329,
        files: ['C:/tmp/product-main.png'],
      },
    },
  ]);
});

test('fails high-priority native tool parameter mistakes before MCP calls', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tools = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_NAVIGATE_PAGE_TOOL_NAME, BROWSEROS_SELECT_OPTION_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult(`${toolName} should not be called`);
        },
      };
    },
  });
  const navigateTool = tools.find(
    (candidate) =>
      candidate.name ===
      createBrowserOSOpenClawNamespacedToolName(BROWSEROS_NAVIGATE_PAGE_TOOL_NAME),
  );
  const selectTool = tools.find(
    (candidate) =>
      candidate.name ===
      createBrowserOSOpenClawNamespacedToolName(BROWSEROS_SELECT_OPTION_TOOL_NAME),
  );

  const navigateResult = await navigateTool?.execute('call-bad-navigate', {
    page: 3,
    action: 'url',
  });
  const selectResult = await selectTool?.execute('call-bad-select', {
    page: 3,
    element: 22,
    label: 'Apparel',
  });

  expect(calls).toEqual([]);
  expect(getResultStatus(navigateResult)).toBe('failed');
  expect(getResultText(navigateResult)).toContain('browseros_navigate_page.url');
  expect(getResultStatus(selectResult)).toBe('failed');
  expect(getResultText(selectResult)).toContain('browseros_select_option.label is not supported');
});

test('recovers page context when derived typing hits a stale element reference', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [
        BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
        BROWSEROS_FOCUS_TOOL_NAME,
        BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      ],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpResult('Active page 4: https://example.test/reloaded-edit');
          }
          if (toolName === BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME) {
            return makeMcpResult('Fresh snapshot with replacement title input');
          }
          throw new Error('stale element 12 not found in current snapshot');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_TYPE_TOOL_NAME);

  const result = await tool?.execute('call-type-stale-element', {
    page: 4,
    element: 12,
    text: 'new title',
    postActionContext: {
      maxSnapshotChars: 20,
    },
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_FOCUS_TOOL_NAME,
      args: { page: 4, element: 12 },
    },
    {
      toolName: BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
      args: {},
    },
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: { page: 4 },
    },
  ]);
  expect(getResultText(result)).toBe('stale element 12 not found in current snapshot');
  expect(result?.details).toMatchObject({
    status: 'failed',
    toolName: BROWSEROS_OPENCLAW_TYPE_TOOL_NAME,
    error: 'stale element 12 not found in current snapshot',
    nativeResults: [
      {
        step: 'focus',
        toolName: BROWSEROS_FOCUS_TOOL_NAME,
        status: 'failed',
      },
    ],
    postActionContext: {
      status: 'ok',
      payload: {
        snapshot: {
          text: 'Fresh snapshot with ',
          truncated: true,
        },
      },
    },
  });
});

test('runs the V21.5 ecommerce upload publish and return-to-list smoke path', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tools = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [
        BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
        BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
        BROWSEROS_FOCUS_TOOL_NAME,
        BROWSEROS_CLEAR_TOOL_NAME,
        BROWSEROS_FILL_TOOL_NAME,
        BROWSEROS_CLICK_TOOL_NAME,
        BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
        'upload_file',
        'select_option',
      ],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME) {
            return makeMcpResult('Active page 12: https://shop.test/admin/products');
          }
          if (toolName === BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME) {
            const page = args.page;
            if (page === 12) {
              return makeMcpResult(
                'V21_5_PRODUCT_LIST V21_5_PRODUCT_ROW_1 V21_5_EDIT_1 V21_5_PRODUCT_ROW_2 V21_5_EDIT_2',
              );
            }
            return makeMcpResult(
              'V21_5_EDITOR V21_5_UPLOAD_DONE V21_5_TITLE_FILLED V21_5_SKU_FILLED V21_5_CATEGORY_SELECTED V21_5_PUBLISH_SAVED',
            );
          }
          if (toolName === 'upload_file') {
            return makeMcpResult('Uploaded /tmp/v21-5-main-image.png');
          }
          if (toolName === 'select_option') {
            return makeMcpResult('Selected category apparel');
          }
          if (toolName === BROWSEROS_CLICK_TOOL_NAME) {
            return makeMcpResult(
              args.element === 305
                ? 'Published listing V21_5_PUBLISH_SAVED'
                : 'Clicked editor control',
            );
          }
          return makeMcpResult(`${toolName} ok`);
        },
      };
    },
  });
  const pageContextTool = tools.find(
    (candidate) => candidate.name === BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
  );
  const clickTool = tools.find(
    (candidate) =>
      candidate.name === createBrowserOSOpenClawNamespacedToolName(BROWSEROS_CLICK_TOOL_NAME),
  );
  const uploadTool = tools.find(
    (candidate) => candidate.name === createBrowserOSOpenClawNamespacedToolName('upload_file'),
  );
  const selectTool = tools.find(
    (candidate) => candidate.name === createBrowserOSOpenClawNamespacedToolName('select_option'),
  );
  const typeTool = tools.find((candidate) => candidate.name === BROWSEROS_OPENCLAW_TYPE_TOOL_NAME);
  const goBackTool = tools.find(
    (candidate) => candidate.name === BROWSEROS_OPENCLAW_GO_BACK_TOOL_NAME,
  );

  const results: Array<BrowserOSOpenClawToolResult | undefined> = [];
  results.push(
    await pageContextTool?.execute('v21-5-list-context', {
      page: 12,
      maxSnapshotChars: 400,
    }),
  );
  results.push(
    await clickTool?.execute('v21-5-open-editor', {
      page: 12,
      element: 101,
      postActionContext: {
        maxSnapshotChars: 400,
      },
    }),
  );
  results.push(
    await uploadTool?.execute('v21-5-upload-image', {
      page: 13,
      element: 201,
      path: '/tmp/v21-5-main-image.png',
      postActionContext: {
        maxSnapshotChars: 400,
      },
    }),
  );
  results.push(
    await typeTool?.execute('v21-5-fill-title', {
      page: 13,
      element: 202,
      text: 'OpenClaw Cotton Tee',
      clear: true,
      postActionContext: {
        maxSnapshotChars: 400,
      },
    }),
  );
  results.push(
    await typeTool?.execute('v21-5-fill-sku', {
      page: 13,
      element: 203,
      text: 'SKU-V21-5',
      clear: true,
      postActionContext: {
        maxSnapshotChars: 400,
      },
    }),
  );
  results.push(
    await selectTool?.execute('v21-5-select-category', {
      page: 13,
      element: 204,
      value: 'apparel',
      postActionContext: {
        maxSnapshotChars: 400,
      },
    }),
  );
  results.push(
    await clickTool?.execute('v21-5-publish', {
      page: 13,
      element: 305,
      postActionContext: {
        maxSnapshotChars: 400,
      },
    }),
  );
  results.push(
    await goBackTool?.execute('v21-5-return-list', {
      page: 13,
    }),
  );
  results.push(
    await pageContextTool?.execute('v21-5-list-after-return', {
      page: 12,
      maxSnapshotChars: 400,
    }),
  );
  results.push(
    await clickTool?.execute('v21-5-continue-next-product', {
      page: 12,
      element: 102,
      postActionContext: {
        maxSnapshotChars: 400,
      },
    }),
  );

  expect(results.every((result) => getResultStatus(result) === 'ok')).toBe(true);
  expect(calls.map((call) => call.toolName)).toEqual([
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    BROWSEROS_CLICK_TOOL_NAME,
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    'upload_file',
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    BROWSEROS_FOCUS_TOOL_NAME,
    BROWSEROS_CLEAR_TOOL_NAME,
    BROWSEROS_FILL_TOOL_NAME,
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    BROWSEROS_FOCUS_TOOL_NAME,
    BROWSEROS_CLEAR_TOOL_NAME,
    BROWSEROS_FILL_TOOL_NAME,
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    'select_option',
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    BROWSEROS_CLICK_TOOL_NAME,
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    BROWSEROS_CLICK_TOOL_NAME,
    BROWSEROS_GET_ACTIVE_PAGE_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  ]);
  expect(calls).toContainEqual({
    toolName: 'upload_file',
    args: {
      page: 13,
      element: 201,
      files: ['/tmp/v21-5-main-image.png'],
    },
  });
  expect(calls).toContainEqual({
    toolName: 'select_option',
    args: {
      page: 13,
      element: 204,
      value: 'apparel',
    },
  });
  expect(results.at(6)?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_CLICK_TOOL_NAME,
    postActionContext: {
      payload: {
        snapshot: {
          text: expect.stringContaining('V21_5_PUBLISH_SAVED'),
        },
      },
    },
  });
  expect(results.at(7)?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_GO_BACK_TOOL_NAME,
    elementReferencePolicy: {
      status: 'stale-after-navigation',
    },
  });
  expect(results.at(8)?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_GET_PAGE_CONTEXT_TOOL_NAME,
  });
});

test('classifies V21.5 ecommerce smoke failures by responsibility layer', async () => {
  const blockedUploadTool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
    },
    createMcpClient() {
      throw new Error('upload_file should fail before MCP when not allowlisted');
    },
  }).find(
    (candidate) => candidate.name === createBrowserOSOpenClawNamespacedToolName('upload_file'),
  );
  const invalidTypeTool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_FOCUS_TOOL_NAME, BROWSEROS_FILL_TOOL_NAME],
    },
    createMcpClient() {
      throw new Error('validation should fail before MCP');
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_TYPE_TOOL_NAME);
  const staleTypeTool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_FOCUS_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool() {
          throw new Error('stale element 7 not found in current snapshot');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_TYPE_TOOL_NAME);
  const runtimeClickTool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_CLICK_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool() {
          throw new Error('BrowserOS process crashed while clicking publish');
        },
      };
    },
  }).find(
    (candidate) =>
      candidate.name === createBrowserOSOpenClawNamespacedToolName(BROWSEROS_CLICK_TOOL_NAME),
  );

  const blockedUploadResult = await blockedUploadTool?.execute('v21-5-blocked-upload', {
    page: 13,
    element: 201,
    path: '/tmp/image.png',
  });
  const invalidTypeResult = await invalidTypeTool?.execute('v21-5-invalid-type', {
    page: 13,
    text: 'missing element',
  });
  const staleTypeResult = await staleTypeTool?.execute('v21-5-stale-type', {
    page: 13,
    element: 7,
    text: 'new title',
  });
  const runtimeClickResult = await runtimeClickTool?.execute('v21-5-runtime-click', {
    page: 13,
    element: 305,
  });

  expect(classifyEcommerceSmokeFailure(blockedUploadResult)).toBe('configuration');
  expect(classifyEcommerceSmokeFailure(invalidTypeResult)).toBe('model/orchestration');
  expect(classifyEcommerceSmokeFailure(staleTypeResult)).toBe('page/context');
  expect(classifyEcommerceSmokeFailure(runtimeClickResult)).toBe('tool/runtime');
});

test('waits for a stable page through native take_snapshot', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const snapshots = ['loading', 'ready', 'ready'];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult(snapshots.shift() ?? 'ready');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME);

  const result = await tool?.execute('call-wait-stable', {
    page: 7,
    stableSamples: 2,
    intervalMs: 1,
    timeoutMs: 1000,
  });

  expect(calls).toHaveLength(3);
  expect(calls.map((call) => call.toolName)).toEqual([
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
  ]);
  expect(calls[0]?.args).toMatchObject({ page: 7 });
  expect(getResultText(result)).toBe('BrowserOS page stabilized after 3 observation(s).');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_WAIT_FOR_STABLE_PAGE_TOOL_NAME,
    nativeToolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
    attempts: 3,
    stableSamples: 2,
    stableObservations: 2,
    page: 7,
  });
});

test('waits for page idle through fixed native evaluate_script probes', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const probes = [
    {
      idle: false,
      readyState: 'interactive',
      readyStateOk: false,
      quietForMs: 10,
    },
    {
      idle: true,
      readyState: 'complete',
      readyStateOk: true,
      quietForMs: 75,
    },
  ];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult(JSON.stringify(probes.shift() ?? probes.at(-1)));
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME);

  const result = await tool?.execute('call-page-idle', {
    page: 7,
    timeoutMs: 1000,
    intervalMs: 1,
    idleMs: 50,
    requiredReadyState: 'complete',
    observeMutations: true,
    observeLongTasks: false,
  });

  expect(calls).toHaveLength(2);
  expect(calls.map((call) => call.toolName)).toEqual([
    BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
  ]);
  expect(calls[0]?.args).toMatchObject({ page: 7 });
  expect(String(calls[0]?.args.script)).toContain('const idleMs = 50');
  expect(String(calls[0]?.args.script)).toContain('const requiredReadyState = "complete"');
  expect(String(calls[0]?.args.script)).toContain('const observeLongTasks = false');
  expect(String(calls[0]?.args.script)).toContain('__browserosOpenClawPageIdle');
  expect(String(calls[0]?.args.script)).toContain('MutationObserver');
  expect(String(calls[0]?.args.script)).toContain('PerformanceObserver');
  expect(String(calls[0]?.args.script)).toContain('performance.getEntriesByType("resource")');
  expect(String(calls[0]?.args.script)).not.toContain('eval(');
  expect(getResultText(result)).toBe('BrowserOS page became idle after 2 probe(s).');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
    nativeToolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    derivedFrom: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
    attempts: 2,
    page: 7,
    timeoutMs: 1000,
    intervalMs: 1,
    idleMs: 50,
    requiredReadyState: 'complete',
    observeMutations: true,
    observeLongTasks: false,
    idleProbe: {
      idle: true,
      readyState: 'complete',
      quietForMs: 75,
    },
  });
});

test('blocks page idle waiting until evaluate_script is allowlisted', async () => {
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
    },
    createMcpClient() {
      throw new Error('page idle should fail before MCP');
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME);

  const result = await tool?.execute('call-page-idle-blocked', {});

  expect(getResultText(result)).toContain('not allowed');
  expect(result?.details).toMatchObject({
    status: 'failed',
    toolName: BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
    nativeToolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    nativeResult: {
      toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    },
  });
});

test('rejects unsupported page idle ready state before BrowserOS MCP', async () => {
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
    },
    createMcpClient() {
      throw new Error('page idle validation should fail before MCP');
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME);

  const result = await tool?.execute('call-page-idle-validation', {
    requiredReadyState: 'loaded',
  });

  expect(getResultText(result)).toContain(
    'requiredReadyState must be one of any, interactive, complete',
  );
  expect(result?.details).toMatchObject({
    status: 'failed',
    toolName: BROWSEROS_OPENCLAW_WAIT_FOR_PAGE_IDLE_TOOL_NAME,
  });
});

test('captures a stable screenshot after repeated native snapshots', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const snapshots = ['loading', 'ready', 'ready'];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME, BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          if (toolName === BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME) {
            return makeMcpImageResult('devicePixelRatio: 2', 'abc', 'image/png');
          }

          return makeMcpResult(snapshots.shift() ?? 'ready');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME);

  const result = await tool?.execute('call-stable-screenshot', {
    page: 7,
    stableSamples: 2,
    intervalMs: 1,
    timeoutMs: 1000,
    format: 'webp',
    quality: 80,
    fullPage: true,
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: { page: 7 },
    },
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: { page: 7 },
    },
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: { page: 7 },
    },
    {
      toolName: BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
      args: {
        page: 7,
        format: 'webp',
        quality: 80,
        fullPage: true,
      },
    },
  ]);
  expect(getResultText(result)).toBe(
    'BrowserOS stable screenshot captured after 3 observation(s).',
  );
  expect(result?.content).toContainEqual({
    type: 'image',
    data: 'abc',
    mimeType: 'image/png',
  });
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
    nativeToolName: BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
    derivedFrom: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME, BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME],
    attempts: 3,
    stableSamples: 2,
    stableObservations: 2,
    page: 7,
    format: 'webp',
    quality: 80,
    fullPage: true,
  });
});

test('blocks stable screenshot until native screenshot is allowlisted', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('ready');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME);

  const result = await tool?.execute('call-stable-screenshot-blocked', {
    stableSamples: 2,
    intervalMs: 1,
    timeoutMs: 1000,
  });

  expect(calls).toEqual([
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: {},
    },
    {
      toolName: BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME,
      args: {},
    },
  ]);
  expect(getResultText(result)).toContain('not allowed');
  expect(result?.details).toMatchObject({
    status: 'failed',
    toolName: BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
    nativeToolName: BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME,
    derivedFrom: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME, BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME],
    attempts: 2,
    stableObservations: 2,
  });
});

test('rejects png stable screenshot quality before BrowserOS MCP', async () => {
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_TAKE_SNAPSHOT_TOOL_NAME, BROWSEROS_TAKE_SCREENSHOT_TOOL_NAME],
    },
    createMcpClient() {
      throw new Error('stable screenshot validation should fail before MCP');
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME);

  const result = await tool?.execute('call-stable-screenshot-validation', {
    format: 'png',
    quality: 80,
  });

  expect(getResultText(result)).toContain('quality can only be used with jpeg or webp format');
  expect(result?.details).toMatchObject({
    status: 'failed',
    toolName: BROWSEROS_OPENCLAW_TAKE_STABLE_SCREENSHOT_TOOL_NAME,
  });
});

test('reads viewport metadata through native evaluate_script', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult('{"viewport":{"innerWidth":1280,"innerHeight":720}}');
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME);

  const result = await tool?.execute('call-get-viewport', {
    page: 2,
  });

  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    args: {
      page: 2,
    },
  });
  expect(String(calls[0]?.args.script)).toContain('window.visualViewport');
  expect(String(calls[0]?.args.script)).toContain('window.screen.availWidth');
  expect(String(calls[0]?.args.script)).not.toContain('eval(');
  expect(getResultText(result)).toBe('{"viewport":{"innerWidth":1280,"innerHeight":720}}');
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME,
    nativeToolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    derivedFrom: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
    page: 2,
  });
});

test('requests viewport resize through native evaluate_script', async () => {
  const calls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
      allowlist: [BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME],
    },
    createMcpClient() {
      return {
        async callTool(toolName, args = {}) {
          calls.push({ toolName, args });
          return makeMcpResult(
            '{"requested":{"width":1440,"height":900,"devicePixelRatio":2},"viewport":{"innerWidth":1440,"innerHeight":900}}',
          );
        },
      };
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME);

  const result = await tool?.execute('call-set-viewport', {
    page: 2,
    width: 1440,
    height: 900,
    devicePixelRatio: 2,
  });

  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    args: {
      page: 2,
    },
  });
  expect(String(calls[0]?.args.script)).toContain(
    'window.resizeTo(requested.width, requested.height)',
  );
  expect(String(calls[0]?.args.script)).toContain('width: 1440');
  expect(String(calls[0]?.args.script)).toContain('devicePixelRatio: 2');
  expect(getResultText(result)).toBe(
    '{"requested":{"width":1440,"height":900,"devicePixelRatio":2},"viewport":{"innerWidth":1440,"innerHeight":900}}',
  );
  expect(result?.details).toMatchObject({
    status: 'ok',
    toolName: BROWSEROS_OPENCLAW_SET_VIEWPORT_TOOL_NAME,
    nativeToolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    width: 1440,
    height: 900,
    devicePixelRatio: 2,
  });
});

test('blocks viewport tools until evaluate_script is allowlisted', async () => {
  const tool = createBrowserOSOpenClawTools({
    config: {
      mcpUrl: 'http://127.0.0.1:9239/mcp',
    },
    createMcpClient() {
      throw new Error('viewport should fail before MCP');
    },
  }).find((candidate) => candidate.name === BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME);

  const result = await tool?.execute('call-get-viewport-blocked', {});

  expect(getResultText(result)).toContain('not allowed');
  expect(result?.details).toMatchObject({
    status: 'failed',
    toolName: BROWSEROS_OPENCLAW_GET_VIEWPORT_TOOL_NAME,
    nativeToolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    nativeResult: {
      toolName: BROWSEROS_EVALUATE_SCRIPT_TOOL_NAME,
    },
  });
});
