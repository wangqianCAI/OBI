import { runCloudRouteMapSelection } from './cloud-model.mjs';
import { discoverLocalEdgeModel, runLocalEdgeRouteMapSelection } from './local-edge-model.mjs';
import { createObservationFromBrowserOSResults } from './page-graph-adapter.mjs';
import { buildRouteMap, buildRouteMapPlanningBrief } from './page-graph-route-map.mjs';
import {
  buildRouteMapSelectionPortInput,
  selectRouteMapDeterministically,
} from './page-graph-route-map-selection.mjs';
import { buildPageGraphEvidence, createNodeDryRun } from './page-graph-runtime.mjs';
import { loadPageGraphSkill, readJsonFile, resolveFromCwd } from './page-graph-skill.mjs';

const DEFAULT_REDACTION = {
  maskedKinds: ['order_id', 'price', 'custom'],
  policyId: 'runtime-provider-redaction-v1',
  status: 'applied',
};

export function createPageGraphRuntimeEvidenceProvider(options = {}) {
  let modelConfigPromise;
  const skillCache = new Map();

  function getLocalEdgeModelConfigPromise(selectionMode) {
    if (selectionMode !== 'local') {
      return null;
    }
    if (options.localEdgeModelConfigPromise) {
      return options.localEdgeModelConfigPromise;
    }
    modelConfigPromise ??= discoverLocalEdgeModel({
      env: options.env,
      fetchImpl: options.fetchImpl,
      timeoutMs: options.modelDiscoveryTimeoutMs ?? 500,
    });
    return modelConfigPromise;
  }

  return async function pageGraphRuntimeEvidenceProvider(params) {
    const activePageResult = resolveActivePageResult(params);
    const snapshotResult = resolveSnapshotResult(params);
    if (activePageResult === null || snapshotResult === null) {
      return null;
    }

    const skill = await loadRuntimeSkill({ options, params, skillCache });
    if (skill === null) {
      return null;
    }

    const observation = createObservationFromBrowserOSResults({
      activePageResult,
      context: {
        activePageToolCallId: params.activePage?.toolCallId,
        capturedAt: params.audit?.timestamp,
        envId: params.envId,
        platform: params.config?.platform,
        redaction: DEFAULT_REDACTION,
        shopId: params.config?.shopId,
        accountId: params.config?.accountId,
        snapshotToolCallId: params.toolCallId,
      },
      snapshotResult: {
        ...snapshotResult,
        nativeTool: params.nativeToolName,
      },
    });
    const dryRun = createNodeDryRun({ graph: skill.graph, observation });
    const pageGraphEvidence = buildPageGraphEvidence({
      dryRun,
      graphPath: skill.graphPath,
      mode: 'runtime-observe',
      observation,
      source: {
        kind: 'runtime_observe',
      },
    });

    const task = normalizeTaskHint(params.taskHint);
    const routeMapSelectionMode = resolveRouteMapSelectionMode({
      evidenceConfig: params.evidenceConfig,
      options,
    });
    const baseRouteMapOutput = buildRouteMap({
      generatedAt: params.audit?.timestamp,
      graph: skill.graph,
      graphPath: skill.graphPath,
      mode: 'runtime-observe',
      observation,
      skill,
      task,
    });
    const selectionResult = await selectRouteMapWithModel({
      baseRouteMap: baseRouteMapOutput.routeMap,
      currentNodeId: dryRun.matchedNode.nodeId ?? dryRun.readiness.routeNodeId,
      graph: skill.graph,
      modelConfigPromise: options.routeMapSelectionProvider
        ? null
        : getLocalEdgeModelConfigPromise(routeMapSelectionMode),
      observation,
      options,
      selectionMode: routeMapSelectionMode,
      task,
    });
    const routeMap = buildRouteMap({
      generatedAt: params.audit?.timestamp,
      graph: skill.graph,
      graphPath: skill.graphPath,
      mode: 'runtime-observe',
      modelSelection: selectionResult.selection,
      observation,
      skill,
      task,
    }).routeMap;
    if (selectionResult.metadata.status !== 'selected') {
      routeMap.warnings.push(`route map selection ${selectionResult.metadata.status}`);
    }

    return {
      pageGraphEvidence,
      edgeModelSelection: selectionResult.metadata,
      taskHints: buildTaskHints(skill.tasks, pageGraphEvidence),
      recoveryHints: buildRecoveryHints(skill.recovery, pageGraphEvidence),
      cacheHints: buildCacheHints(dryRun.cacheCandidate, pageGraphEvidence),
      routeMap,
      routeMapPlanningBrief: buildRouteMapPlanningBrief(routeMap),
    };
  };
}

async function loadRuntimeSkill({ options, params, skillCache }) {
  const skillDir =
    options.skillDir ??
    params.evidenceConfig?.skillDir ??
    options.skillDirs?.[params.evidenceConfig?.skillId] ??
    options.skillDirs?.[params.config?.platform];
  if (skillDir !== undefined) {
    const key = `skill:${resolveFromCwd(skillDir)}`;
    if (!skillCache.has(key)) {
      skillCache.set(key, loadPageGraphSkill(skillDir));
    }
    return skillCache.get(key);
  }

  const graphPath = options.graphPath ?? params.evidenceConfig?.graphPath;
  if (graphPath === undefined) {
    return null;
  }

  const key = `graph:${resolveFromCwd(graphPath)}`;
  if (!skillCache.has(key)) {
    skillCache.set(
      key,
      readJsonFile(graphPath).then((graph) => ({
        graph,
        graphPath: resolveFromCwd(graphPath),
        recovery: null,
        tasks: null,
      })),
    );
  }
  return skillCache.get(key);
}

function resolveRouteMapSelectionMode({ evidenceConfig, options }) {
  const rawValue = options.routeMapSelectionMode ?? evidenceConfig?.routeMapSelection;
  if (rawValue === 'deterministic' || rawValue === 'cloud' || rawValue === 'local') {
    return rawValue;
  }
  return 'local';
}

async function selectRouteMapWithModel({
  baseRouteMap,
  currentNodeId,
  graph,
  modelConfigPromise,
  observation,
  options,
  selectionMode,
  task,
}) {
  if (selectionMode === 'deterministic') {
    return {
      metadata: {
        mode: 'deterministic',
        status: 'selected',
      },
      selection: deterministicRouteMapSelection({
        baseRouteMap,
        currentNodeId,
        graph,
        task,
      }).selection,
    };
  }

  const deterministic = deterministicRouteMapSelection({
    baseRouteMap,
    currentNodeId,
    graph,
    task,
  });
  if (options.routeMapSelectionProvider) {
    try {
      const selection = await options.routeMapSelectionProvider({
        candidatePaths: deterministic.candidatePaths,
        currentNodeId,
        graph,
        observation,
        portInput: buildRouteMapSelectionPortInput({
          currentNodeId,
          graph,
          routeMap: baseRouteMap,
          task,
        }),
        routeMap: baseRouteMap,
        task,
      });
      return {
        metadata: {
          mode: options.routeMapSelectionProviderMode ?? 'route-map-selection-provider',
          provider: 'custom',
          status: selection ? 'selected' : deterministic.selection ? 'deterministic_fallback' : 'fallback',
        },
        selection: selection ?? deterministic.selection,
      };
    } catch (error) {
      return {
        metadata: {
          mode: options.routeMapSelectionProviderMode ?? 'route-map-selection-provider',
          provider: 'custom',
          status: deterministic.selection ? 'deterministic_fallback' : 'fallback',
          warning: `custom route selection failed: ${redactError(error)}`,
        },
        selection: deterministic.selection,
      };
    }
  }

  if (selectionMode === 'cloud') {
    try {
      const result = await runCloudRouteMapSelection({
        configPath: options.cloudModelConfigPath ?? options.configPath,
        currentNodeId,
        env: options.env,
        fetchImpl: options.fetchImpl,
        graph,
        routeMap: baseRouteMap,
        task,
        timeoutMs: options.routeMapSelectionTimeoutMs ?? options.modelTimeoutMs,
      });
      if (!result.available || !result.selection) {
        return {
          metadata: {
            mode: 'cloud-model',
            model: result.model,
            provider: result.provider,
            status: deterministic.selection ? 'deterministic_fallback' : 'fallback',
            warning: result.warning ?? 'cloud route selection unavailable',
          },
          selection: deterministic.selection,
        };
      }

      return {
        metadata: {
          mode: 'cloud-model',
          model: result.model,
          provider: result.provider,
          rawResponseLength: result.rawResponseLength,
          status: 'selected',
        },
        selection: result.selection,
      };
    } catch (error) {
      return {
        metadata: {
          mode: 'cloud-model',
          status: deterministic.selection ? 'deterministic_fallback' : 'fallback',
          warning: `cloud route selection failed: ${redactError(error)}`,
        },
        selection: deterministic.selection,
      };
    }
  }

  if (modelConfigPromise === null) {
    return {
      metadata: {
        mode: 'deterministic',
        status: deterministic.selection ? 'selected' : 'fallback',
        warning: deterministic.warning ?? undefined,
      },
      selection: deterministic.selection,
    };
  }

  try {
    const modelConfig = await modelConfigPromise;
    const result = await runLocalEdgeRouteMapSelection({
      currentNodeId,
      graph,
      modelConfig,
      observation,
      routeMap: baseRouteMap,
      task,
      timeoutMs: options.routeMapSelectionTimeoutMs ?? options.modelTimeoutMs,
    });
    if (!result.available || !result.selection) {
      return {
        metadata: {
          mode: 'local-edge-model',
          model: result.model,
          provider: result.provider,
          status: deterministic.selection ? 'deterministic_fallback' : 'fallback',
          warning: result.warning ?? 'local edge model route selection unavailable',
        },
        selection: deterministic.selection,
      };
    }

    return {
      metadata: {
        mode: 'local-edge-model',
        model: result.model,
        provider: result.provider,
        rawResponseLength: result.rawResponseLength,
        status: 'selected',
      },
      selection: result.selection,
    };
  } catch (error) {
    return {
      metadata: {
        mode: 'local-edge-model',
        status: deterministic.selection ? 'deterministic_fallback' : 'fallback',
        warning: `local edge model route selection failed: ${redactError(error)}`,
      },
      selection: deterministic.selection,
    };
  }
}

function deterministicRouteMapSelection({ baseRouteMap, currentNodeId, graph, task }) {
  return selectRouteMapDeterministically({
    currentNodeId,
    graph,
    routeMap: baseRouteMap,
    task,
  });
}

function redactError(error) {
  return (error instanceof Error ? error.message : String(error))
    .replace(/\b(token|authorization|bearer|cookie)\s*[:=]\s*[^,\s]+/gi, '$1=<redacted>')
    .slice(0, 240);
}

function resolveActivePageResult(params) {
  if (params.activePage?.result !== undefined) {
    return params.activePage.result;
  }
  if (params.nativeToolName === 'get_active_page') {
    return params.result;
  }
  if (readPageRecord(params.result?.structuredContent) !== null) {
    return params.result;
  }
  return null;
}

function resolveSnapshotResult(params) {
  if (
    params.nativeToolName === 'take_snapshot' ||
    params.nativeToolName === 'take_enhanced_snapshot'
  ) {
    return params.result;
  }
  if (readSnapshotRecord(params.result?.structuredContent) !== null) {
    return params.result;
  }
  return null;
}

function normalizeTaskHint(value) {
  if (typeof value !== 'string') {
    return undefined;
  }
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length > 0 ? text.slice(0, 500) : undefined;
}

function buildTaskHints(tasks, evidence) {
  if (!Array.isArray(tasks?.tasks) || evidence.status !== 'verified') {
    return [];
  }

  const matchedNodeId = evidence.graph?.matchedNodeId;
  return tasks.tasks
    .filter(
      (task) =>
        task?.kind === 'read_summary' &&
        task?.expected?.status === 'answerable' &&
        task?.expected?.matchedNodeId === matchedNodeId,
    )
    .map((task) => ({
      taskId: task.taskId,
      intent: task.intent,
      kind: task.kind,
      confidence: evidence.graph?.matchConfidence ?? 0,
    }));
}

function buildRecoveryHints(recovery, evidence) {
  const failure = evidence.failure;
  if (!Array.isArray(recovery?.strategies) || failure === null || failure === undefined) {
    return [];
  }

  const matches = recovery.strategies.filter(
    (strategy) =>
      strategy?.trigger?.expectedFailureCode === failure.code &&
      strategy?.trigger?.expectedFailureLayer === failure.layer,
  );

  return matches.map((strategy) => ({
    strategyId: strategy.strategyId,
    scenario: strategy.scenario,
    mode: strategy.recovery?.mode,
    failureCode: failure.code,
    confidence: matches.length === 1 ? 1 : 0.5,
  }));
}

function buildCacheHints(cacheCandidate, evidence) {
  if (!cacheCandidate || evidence.cache === null) {
    return [];
  }

  return [
    {
      cacheKey: cacheCandidate.cacheKey,
      cacheType: cacheCandidate.cacheType,
      pageKey: cacheCandidate.pageKey,
      ttlSeconds: secondsBetween(cacheCandidate.capturedAt, cacheCandidate.expiresAt),
      confidence: evidence.graph?.matchConfidence ?? 0,
    },
  ];
}

function secondsBetween(start, end) {
  const startMs = Date.parse(start);
  const endMs = Date.parse(end);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return undefined;
  }
  return Math.round((endMs - startMs) / 1000);
}

function readPageRecord(value) {
  if (!isRecord(value)) {
    return null;
  }
  if (isRecord(value.page)) {
    return value.page;
  }
  if (isRecord(value.activePage)) {
    return value.activePage;
  }
  return null;
}

function readSnapshotRecord(value) {
  if (!isRecord(value)) {
    return null;
  }
  if (value.snapshot !== undefined) {
    return value.snapshot;
  }
  return null;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
