declare module 'openclaw/plugin-sdk/plugin-entry' {
  export type AgentToolResult<TDetails = unknown> = {
    content: Array<
      | {
          type: 'text';
          text: string;
        }
      | {
          type: 'image';
          data: string;
          mimeType: string;
        }
    >;
    details?: TDetails;
  };

  export type AnyAgentTool = {
    label?: string;
    name: string;
    description?: string;
    parameters?: unknown;
    ownerOnly?: boolean;
    displaySummary?: string;
    execute(
      this: void,
      toolCallId: string,
      params: unknown,
      signal?: AbortSignal,
      onUpdate?: (update: unknown) => void,
    ): Promise<AgentToolResult<unknown>>;
  };

  export type OpenClawPluginToolContext = {
    sessionKey?: string;
    config?: unknown;
    runtimeConfig?: unknown;
    getRuntimeConfig?: () => unknown;
  };

  export type OpenClawPluginToolFactory = (
    ctx: OpenClawPluginToolContext,
  ) => AnyAgentTool | AnyAgentTool[] | null | undefined;

  export type PluginLogger = {
    debug?: (message: string, context?: Record<string, unknown>) => void;
    info: (message: string, context?: Record<string, unknown>) => void;
    warn: (message: string, context?: Record<string, unknown>) => void;
    error: (message: string, context?: Record<string, unknown>) => void;
  };

  export type OpenClawPluginApi = {
    pluginConfig?: unknown;
    logger: PluginLogger;
    registerTool(
      tool: AnyAgentTool | OpenClawPluginToolFactory,
      options?: {
        names?: string[];
      },
    ): void;
  };

  export type OpenClawPluginConfigSchema = {
    safeParse?: (value: unknown) => {
      success: boolean;
      data?: unknown;
      error?: {
        issues?: Array<{
          path: Array<string | number>;
          message: string;
        }>;
      };
    };
    parse?: (value: unknown) => unknown;
    validate?: (value: unknown) =>
      | {
          ok: true;
          value?: unknown;
        }
      | {
          ok: false;
          errors: string[];
        };
    uiHints?: Record<string, unknown>;
    jsonSchema?: Record<string, unknown>;
  };

  export type OpenClawPluginDefinition = {
    id: string;
    name: string;
    description: string;
    configSchema?: OpenClawPluginConfigSchema;
    register: (api: OpenClawPluginApi) => void;
  };

  export function definePluginEntry(options: OpenClawPluginDefinition): OpenClawPluginDefinition;
}
