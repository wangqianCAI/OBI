import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

interface BrowserOSMcpClientInfo {
  name: string;
  version: string;
}

export interface BrowserOSMcpContentItem {
  type: string;
  text?: string;
  data?: string;
  mimeType?: string;
}

export interface BrowserOSMcpToolResult {
  content: readonly BrowserOSMcpContentItem[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface BrowserOSMcpCallResult {
  text: string;
  raw: BrowserOSMcpToolResult;
  structuredContent?: Record<string, unknown>;
}

export interface BrowserOSMcpClientLike {
  callTool(toolName: string, args?: Record<string, unknown>): Promise<BrowserOSMcpCallResult>;
}

export interface BrowserOSMcpClientOptions {
  clientName?: string;
  clientVersion?: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
  sdk?: BrowserOSMcpSdk;
}

interface BrowserOSMcpTransport {
  close(): Promise<void>;
}

interface BrowserOSMcpClientSession {
  connect(transport: BrowserOSMcpTransport): Promise<void>;
  callTool(params: {
    name: string;
    arguments: Record<string, unknown>;
  }): Promise<BrowserOSMcpToolResult>;
  close(): Promise<void>;
}

interface BrowserOSMcpSdk {
  createClient(clientInfo: BrowserOSMcpClientInfo): BrowserOSMcpClientSession;
  createTransport(serverUrl: string, headers: Record<string, string>): BrowserOSMcpTransport;
}

const DEFAULT_CLIENT_NAME = 'openclaw-browseros-extension';
const DEFAULT_CLIENT_VERSION = '2026.5.14-beta.1';
const DEFAULT_TIMEOUT_MS = 65_000;

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function normalizeServerUrl(serverUrl: string): string {
  const trimmed = serverUrl.trim();
  if (trimmed.length === 0) {
    throw new TypeError('BrowserOS MCP URL is required');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new TypeError(`Invalid BrowserOS MCP URL: ${serverUrl}`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new TypeError(`Invalid BrowserOS MCP URL protocol: ${parsed.protocol || serverUrl}`);
  }

  return parsed.toString();
}

function getTextContent(result: BrowserOSMcpToolResult): string {
  return result.content
    .filter((item) => item.type === 'text' && isString(item.text))
    .map((item) => item.text ?? '')
    .join('\n');
}

export function createBrowserOSCallResult(result: BrowserOSMcpToolResult): BrowserOSMcpCallResult {
  return {
    text: getTextContent(result),
    raw: result,
    ...(result.structuredContent === undefined
      ? {}
      : { structuredContent: result.structuredContent }),
  };
}

function formatToolError(toolName: string, result: BrowserOSMcpToolResult): Error {
  const text = getTextContent(result);
  const message =
    text.trim().length > 0 ? text.trim() : `BrowserOS MCP tool "${toolName}" returned an error`;

  return new Error(message, { cause: result });
}

function formatCallError(toolName: string, serverUrl: string, error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  return new Error(`BrowserOS MCP tool "${toolName}" failed for ${serverUrl}: ${message}`, {
    cause: error instanceof Error ? error : undefined,
  });
}

function createDefaultSdk(): BrowserOSMcpSdk {
  return {
    createClient(clientInfo: BrowserOSMcpClientInfo) {
      return new Client(clientInfo) as unknown as BrowserOSMcpClientSession;
    },
    createTransport(serverUrl: string, headers: Record<string, string>) {
      return new StreamableHTTPClientTransport(new URL(serverUrl), {
        requestInit: {
          headers,
        },
      }) as unknown as BrowserOSMcpTransport;
    },
  };
}

async function closeQuietly(resource: { close(): Promise<void> }): Promise<void> {
  try {
    await resource.close();
  } catch {
    // Preserve the original MCP failure.
  }
}

export class BrowserOSMcpClient implements BrowserOSMcpClientLike {
  readonly serverUrl: string;
  readonly clientName: string;
  readonly clientVersion: string;
  readonly timeoutMs: number;

  #headers: Record<string, string>;
  #sdk: BrowserOSMcpSdk;

  constructor(serverUrl: string, options: BrowserOSMcpClientOptions = {}) {
    this.serverUrl = normalizeServerUrl(serverUrl);
    this.clientName = options.clientName ?? DEFAULT_CLIENT_NAME;
    this.clientVersion = options.clientVersion ?? DEFAULT_CLIENT_VERSION;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#headers = {
      'X-BrowserOS-Source': this.clientName,
      ...(options.headers ?? {}),
    };
    this.#sdk = options.sdk ?? createDefaultSdk();
  }

  async callTool(
    toolName: string,
    args: Record<string, unknown> = {},
  ): Promise<BrowserOSMcpCallResult> {
    const raw = await this.#callRawTool(toolName, args);
    return createBrowserOSCallResult(raw);
  }

  async #callRawTool(
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<BrowserOSMcpToolResult> {
    const client = this.#sdk.createClient({
      name: this.clientName,
      version: this.clientVersion,
    });
    const transport = this.#sdk.createTransport(this.serverUrl, this.#headers);

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let timeoutError: Error | undefined;

    try {
      await client.connect(transport);

      const callPromise = client.callTool({
        name: toolName,
        arguments: args,
      });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutError = new Error(
          `BrowserOS MCP tool "${toolName}" timed out after ${this.timeoutMs}ms`,
        );
        timeoutId = setTimeout(() => {
          reject(timeoutError);
        }, this.timeoutMs);
      });

      const result = (await Promise.race([callPromise, timeoutPromise])) as BrowserOSMcpToolResult;

      if (result.isError) {
        throw formatToolError(toolName, result);
      }

      return result;
    } catch (error) {
      if (error === timeoutError) {
        throw error;
      }

      throw formatCallError(toolName, this.serverUrl, error);
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }

      await Promise.allSettled([closeQuietly(client), closeQuietly(transport)]);
    }
  }
}
