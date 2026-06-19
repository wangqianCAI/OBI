import { formatDomEvidenceForPrompt } from './page-graph-dom-affordance.mjs';
import { extractSnapshotElements } from './page-graph-edge-actions.mjs';
import { buildRouteMapSelectionPortInput } from './page-graph-route-map-selection.mjs';

const DEFAULT_OLLAMA_ENDPOINT = 'http://127.0.0.1:11434';
const DEFAULT_TIMEOUT_MS = 60_000;
const LOCAL_NAVIGATION_BATCH_SIZE = 24;
const LOCAL_NAVIGATION_ID_SELECTION_NUM_PREDICT = 512;
const BLOCKED_GRAPH_TEXT = [
  '提交审核',
  '导出数据',
  '导出',
  '提交',
  '保存',
  '发布同款',
  '发布',
  '退款',
  '充值',
  '提现',
  '授权',
];
const JSON_REPAIR_NUM_PREDICT = 1536;

const EDGE_EXTRACTION_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  required: ['pageKeyHint', 'landmarks', 'summary', 'warnings'],
  properties: {
    pageKeyHint: { type: ['string', 'null'] },
    landmarks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: true,
        required: ['kind', 'text', 'confidence'],
        properties: {
          kind: { type: 'string' },
          text: { type: 'string' },
          confidence: { type: 'number' },
        },
      },
    },
    summary: {
      type: 'object',
      additionalProperties: true,
      required: ['text', 'confidence'],
      properties: {
        text: { type: 'string' },
        confidence: { type: 'number' },
      },
    },
    warnings: { type: 'array', items: { type: 'string' } },
  },
};

const EDGE_ACTION_PROPOSAL_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  required: ['proposals'],
  properties: {
    proposals: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: true,
        required: ['intent', 'targetText', 'element', 'confidence', 'reason'],
        properties: {
          intent: { type: 'string' },
          targetText: { type: 'string' },
          element: { type: 'integer' },
          confidence: { type: 'number' },
          reason: { type: 'string' },
        },
      },
    },
  },
};

const EDGE_GRAPH_DISCOVERY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['nodes', 'transitions', 'notAnswerablePages', 'warnings'],
  properties: {
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: true,
        required: [
          'nodeIdHint',
          'pageKeyHint',
          'businessDomain',
          'urlPatterns',
          'titleHints',
          'landmarkGroups',
          'sourceObservationIds',
          'sourceSummary',
          'risk',
          'confidence',
          'reason',
        ],
        properties: {
          nodeIdHint: { type: 'string' },
          pageKeyHint: { type: 'string' },
          businessDomain: { type: 'string' },
          urlPatterns: { type: 'array', items: { type: 'string' } },
          titleHints: { type: 'array', items: { type: 'string' } },
          landmarkGroups: {
            type: 'array',
            items: { type: 'array', items: { type: 'string' } },
          },
          sourceObservationIds: { type: 'array', items: { type: 'string' } },
          sourceSummary: { type: 'string' },
          interactionPatterns: { type: 'array', items: { type: 'object' } },
          risk: { type: 'string' },
          confidence: { type: 'number' },
          reason: { type: 'string' },
        },
      },
    },
    transitions: { type: 'array', items: { type: 'object' } },
    notAnswerablePages: { type: 'array', items: { type: 'object' } },
    warnings: { type: 'array', items: { type: 'string' } },
  },
};

const EDGE_NAVIGATION_DISCOVERY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['candidates', 'warnings'],
  properties: {
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: true,
        required: [
          'targetText',
          'element',
          'action',
          'risk',
          'businessDomain',
          'intentHint',
          'transitionScope',
          'confidence',
          'reason',
        ],
        properties: {
          targetText: { type: 'string' },
          element: { type: 'integer' },
          action: { type: 'string' },
          risk: { type: 'string' },
          businessDomain: { type: 'string' },
          intentHint: { type: 'string' },
          transitionScope: { type: 'string' },
          candidateClass: { type: 'string' },
          expectedOutcome: { type: 'string' },
          interactionCluster: { type: 'object', additionalProperties: true },
          confidence: { type: 'number' },
          reason: { type: 'string' },
        },
      },
    },
    warnings: { type: 'array', items: { type: 'string' } },
  },
};

export const EDGE_NAVIGATION_ID_SELECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['auto', 'shadow', 'recordOnly', 'warnings'],
  properties: {
    auto: { type: 'array', items: { type: 'integer' } },
    shadow: { type: 'array', items: { type: 'integer' } },
    recordOnly: { type: 'array', items: { type: 'integer' } },
    ignore: { type: 'array', items: { type: 'integer' } },
    warnings: { type: 'array', items: { type: 'string' } },
  },
};

const ROUTE_MAP_SELECTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['selectedNodeIds', 'selectedEdgeIds', 'selectedStateTransitionIds', 'intent', 'reasons', 'warnings'],
  properties: {
    selectedNodeIds: { type: 'array', items: { type: 'string' } },
    selectedEdgeIds: { type: 'array', items: { type: 'string' } },
    selectedStateTransitionIds: { type: 'array', items: { type: 'string' } },
    intent: { type: ['string', 'null'] },
    reasons: {
      type: 'object',
      additionalProperties: { type: 'string' },
    },
    warnings: { type: 'array', items: { type: 'string' } },
  },
};

export async function discoverLocalEdgeModel(options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const aiDir = options.aiDir ?? `${env.HOME ?? ''}/ai`;

  const explicitEndpoint = firstNonEmpty([
    env.PAGE_GRAPH_EDGE_MODEL_ENDPOINT,
    env.LOCAL_EDGE_MODEL_ENDPOINT,
    env.OLLAMA_HOST,
  ]);
  const explicitModel = firstNonEmpty([
    env.PAGE_GRAPH_EDGE_MODEL,
    env.LOCAL_EDGE_MODEL,
    env.OLLAMA_MODEL,
  ]);

  if (explicitEndpoint) {
    return {
      aiDir,
      available: true,
      endpoint: normalizeEndpoint(explicitEndpoint),
      model: explicitModel,
      provider: inferProvider(explicitEndpoint),
      source: 'env',
    };
  }

  const ollama = await probeOllama({
    endpoint: DEFAULT_OLLAMA_ENDPOINT,
    fetchImpl,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  if (ollama.available) {
    return {
      aiDir,
      ...ollama,
      source: 'ollama-probe',
    };
  }

  return {
    aiDir,
    available: false,
    endpoint: null,
    model: null,
    provider: null,
    source: 'not-found',
  };
}

export async function runLocalEdgeExtraction({ fetchImpl = fetch, observation, modelConfig, timeoutMs }) {
  if (!modelConfig?.available) {
    return {
      available: false,
      provider: null,
      model: null,
      extraction: null,
      warning: 'local edge model is not configured or not reachable',
    };
  }

  if (modelConfig.provider !== 'ollama') {
    return {
      available: false,
      provider: modelConfig.provider,
      model: modelConfig.model,
      extraction: null,
      warning: `unsupported local edge model provider: ${modelConfig.provider}`,
    };
  }

  const model = modelConfig.model;
  if (!model) {
    return {
      available: false,
      provider: modelConfig.provider,
      model: null,
      extraction: null,
      warning: 'ollama is reachable but no model is available',
    };
  }

  const prompt = buildEdgeExtractionPrompt(observation);
  const response = await callOllamaGenerate({
    endpoint: modelConfig.endpoint,
    fetchImpl,
    model,
    format: EDGE_EXTRACTION_SCHEMA,
    prompt,
    timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  const parsed = await parseOrRepairJsonObject({
    endpoint: modelConfig.endpoint,
    fetchImpl,
    format: EDGE_EXTRACTION_SCHEMA,
    model,
    originalPrompt: prompt,
    rawText: response.response,
    timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });

  return {
    available: true,
    provider: modelConfig.provider,
    model,
    extraction: parsed.value,
    jsonRepairAttempted: parsed.repairAttempted,
    jsonRepairSucceeded: parsed.repairSucceeded,
    rawResponseLength: response.response.length,
  };
}

export async function runLocalEdgeActionProposal({
  allowedIntents = [],
  fetchImpl = fetch,
  observation,
  modelConfig,
  timeoutMs,
}) {
  if (!modelConfig?.available) {
    return {
      available: false,
      provider: null,
      model: null,
      proposals: [],
      warning: 'local edge model is not configured or not reachable',
    };
  }

  if (modelConfig.provider !== 'ollama') {
    return {
      available: false,
      provider: modelConfig.provider,
      model: modelConfig.model,
      proposals: [],
      warning: `unsupported local edge model provider: ${modelConfig.provider}`,
    };
  }

  const model = modelConfig.model;
  if (!model) {
    return {
      available: false,
      provider: modelConfig.provider,
      model: null,
      proposals: [],
      warning: 'ollama is reachable but no model is available',
    };
  }

  const prompt = buildEdgeActionProposalPrompt({ allowedIntents, observation });
  const response = await callOllamaGenerate({
    endpoint: modelConfig.endpoint,
    fetchImpl,
    format: EDGE_ACTION_PROPOSAL_SCHEMA,
    model,
    prompt,
    timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  const parsed = await parseOrRepairJsonObject({
    endpoint: modelConfig.endpoint,
    fetchImpl,
    format: EDGE_ACTION_PROPOSAL_SCHEMA,
    model,
    originalPrompt: prompt,
    rawText: response.response,
    timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  const proposal = parsed.value;

  return {
    available: true,
    provider: modelConfig.provider,
    model,
    jsonRepairAttempted: parsed.repairAttempted,
    jsonRepairSucceeded: parsed.repairSucceeded,
    proposals: Array.isArray(proposal.proposals) ? proposal.proposals : [],
    rawResponseLength: response.response.length,
  };
}

export async function runLocalEdgeGraphDiscovery({
  existingNodeHints = [],
  fetchImpl = fetch,
  graphEvidence = null,
  modelConfig,
  observations,
  targetPath = null,
  timeoutMs,
}) {
  if (!modelConfig?.available) {
    return {
      available: false,
      candidate: null,
      model: null,
      provider: null,
      warning: 'local edge model is not configured or not reachable',
    };
  }

  if (modelConfig.provider !== 'ollama') {
    return {
      available: false,
      candidate: null,
      model: modelConfig.model,
      provider: modelConfig.provider,
      warning: `unsupported local edge model provider: ${modelConfig.provider}`,
    };
  }

  const model = modelConfig.model;
  if (!model) {
    return {
      available: false,
      candidate: null,
      model: null,
      provider: modelConfig.provider,
      warning: 'ollama is reachable but no model is available',
    };
  }

  const prompt = buildEdgeGraphDiscoveryPrompt(observations, {
    existingNodeHints,
    graphEvidence,
    targetPath,
  });
  const response = await callOllamaGenerate({
    endpoint: modelConfig.endpoint,
    fetchImpl,
    format: EDGE_GRAPH_DISCOVERY_SCHEMA,
    model,
    numPredict: 4096,
    prompt,
    timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  let candidate = null;
  let parsed = null;
  try {
    parsed = await parseOrRepairJsonObject({
      endpoint: modelConfig.endpoint,
      fetchImpl,
      format: EDGE_GRAPH_DISCOVERY_SCHEMA,
      model,
      numPredict: 4096,
      originalPrompt: prompt,
      rawText: response.response,
      timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
    });
    candidate = sanitizeGraphDiscoveryCandidate(parsed.value);
  } catch (error) {
    return {
      available: false,
      candidate: null,
      model,
      provider: modelConfig.provider,
      rawResponseLength: response.response?.length ?? 0,
      warning: `local edge graph discovery returned invalid JSON: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }

  return {
    available: true,
    candidate,
    jsonRepairAttempted: parsed?.repairAttempted === true,
    jsonRepairSucceeded: parsed?.repairSucceeded === true,
    model,
    provider: modelConfig.provider,
    rawResponseLength: response.response.length,
  };
}

export function sanitizeGraphDiscoveryCandidate(candidate) {
  return sanitizeGraphCandidateValue(candidate);
}

export async function runLocalEdgeNavigationDiscovery({
  explorationProfile = 'focused',
  fetchImpl = fetch,
  modelConfig,
  navigationContext = null,
  observation,
  timeoutMs,
}) {
  if (!modelConfig?.available) {
    return {
      available: false,
      candidate: null,
      model: null,
      provider: null,
      warning: 'local edge model is not configured or not reachable',
    };
  }

  if (modelConfig.provider !== 'ollama') {
    return {
      available: false,
      candidate: null,
      model: modelConfig.model,
      provider: modelConfig.provider,
      warning: `unsupported local edge model provider: ${modelConfig.provider}`,
    };
  }

  const model = modelConfig.model;
  if (!model) {
    return {
      available: false,
      candidate: null,
      model: null,
      provider: modelConfig.provider,
      warning: 'ollama is reachable but no model is available',
    };
  }

  const candidates = buildLocalNavigationPromptCandidates(observation);
  const batches = chunkArray(candidates, LOCAL_NAVIGATION_BATCH_SIZE);
  const selected = {
    auto: [],
    shadow: [],
    recordOnly: [],
    ignore: [],
  };
  const batchSummaries = [];
  const warnings = [];
  let rawResponseLength = 0;
  let jsonRepairAttempted = false;
  let jsonRepairSucceeded = false;
  const prompts = [];
  const rawResponses = [];

  for (const [batchIndex, batch] of batches.entries()) {
    const prompt = buildEdgeNavigationIdSelectionPrompt(observation, {
      batch,
      batchIndex,
      batchCount: batches.length,
      explorationProfile,
      navigationContext,
    });
    prompts.push({
      batchIndex,
      elementIds: batch.map((candidate) => candidate.element),
      prompt,
    });
    let response = null;
    try {
      response = await callOllamaGenerate({
        endpoint: modelConfig.endpoint,
        fetchImpl,
        format: EDGE_NAVIGATION_ID_SELECTION_SCHEMA,
        model,
        numPredict: LOCAL_NAVIGATION_ID_SELECTION_NUM_PREDICT,
        prompt,
        timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
      });
      rawResponseLength += response.response?.length ?? 0;
      rawResponses.push({
        batchIndex,
        elementIds: batch.map((candidate) => candidate.element),
        response: response.response ?? '',
      });
      const parsed = await parseOrRepairJsonObject({
        endpoint: modelConfig.endpoint,
        fetchImpl,
        format: EDGE_NAVIGATION_ID_SELECTION_SCHEMA,
        model,
        numPredict: LOCAL_NAVIGATION_ID_SELECTION_NUM_PREDICT,
        originalPrompt: prompt,
        rawText: response.response,
        timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
      });
      jsonRepairAttempted ||= parsed.repairAttempted;
      jsonRepairSucceeded ||= parsed.repairSucceeded;

      const batchSelection = normalizeNavigationIdSelection(parsed.value, batch);
      appendUniqueIds(selected.auto, batchSelection.auto);
      appendUniqueIds(selected.shadow, batchSelection.shadow);
      appendUniqueIds(selected.recordOnly, batchSelection.recordOnly);
      appendUniqueIds(selected.ignore, batchSelection.ignore);
      warnings.push(...batchSelection.warnings);
      batchSummaries.push({
        batchIndex,
        elementIds: batch.map((candidate) => candidate.element),
        failed: false,
        jsonRepairAttempted: parsed.repairAttempted,
        jsonRepairSucceeded: parsed.repairSucceeded,
        rawResponseLength: response.response?.length ?? 0,
        selected: {
          auto: batchSelection.auto,
          shadow: batchSelection.shadow,
          recordOnly: batchSelection.recordOnly,
          ignore: batchSelection.ignore,
        },
        warnings: batchSelection.warnings,
      });
    } catch (error) {
      jsonRepairAttempted ||= response !== null;
      if (response && !rawResponses.some((entry) => entry.batchIndex === batchIndex)) {
        rawResponses.push({
          batchIndex,
          elementIds: batch.map((candidate) => candidate.element),
          response: response.response ?? '',
        });
      }
      warnings.push(
        `navigation id selection batch ${batchIndex + 1}/${batches.length} failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      batchSummaries.push({
        batchIndex,
        elementIds: batch.map((candidate) => candidate.element),
        failed: true,
        jsonRepairAttempted: response !== null,
        jsonRepairSucceeded: false,
        rawResponseLength: response?.response?.length ?? 0,
        selected: {
          auto: [],
          shadow: [],
          recordOnly: [],
          ignore: [],
        },
        warning: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const selectedElementIds = new Set([
    ...selected.auto,
    ...selected.shadow,
    ...selected.recordOnly,
    ...selected.ignore,
  ]);
  const elementById = new Map(candidates.map((candidate) => [candidate.element, candidate]));
  const candidate = {
    protocol: 'local_navigation_id_selection_v1',
    auto: selected.auto,
    shadow: selected.shadow,
    recordOnly: selected.recordOnly,
    ignore: selected.ignore,
    selectedElementIds: [...selectedElementIds],
    candidates: buildNavigationSelectionProposals({ elementById, selected }),
    batches: batchSummaries,
    batchCount: batches.length,
    failedBatchCount: batchSummaries.filter((batch) => batch.failed).length,
    navigationContext: summarizeNavigationContext(navigationContext),
    warnings,
  };

  return {
    available: true,
    batchCount: batches.length,
    candidate,
    failedBatchCount: candidate.failedBatchCount,
    jsonRepairAttempted,
    jsonRepairSucceeded,
    model,
    prompt: prompts.length === 1 ? prompts[0].prompt : prompts,
    provider: modelConfig.provider,
    protocol: candidate.protocol,
    rawResponse: rawResponses.length === 1 ? rawResponses[0].response : rawResponses,
    rawResponseLength,
    warning: warnings.length > 0 ? warnings.join('; ') : null,
  };
}

export async function runLocalEdgeRouteMapSelection({
  currentNodeId,
  fetchImpl = fetch,
  graph,
  modelConfig,
  observation,
  routeMap,
  task,
  timeoutMs,
}) {
  if (!modelConfig?.available) {
    return {
      available: false,
      model: null,
      provider: null,
      selection: null,
      warning: 'local edge model is not configured or not reachable',
    };
  }

  if (modelConfig.provider !== 'ollama') {
    return {
      available: false,
      model: modelConfig.model,
      provider: modelConfig.provider,
      selection: null,
      warning: `unsupported local edge model provider: ${modelConfig.provider}`,
    };
  }

  const model = modelConfig.model;
  if (!model) {
    return {
      available: false,
      model: null,
      provider: modelConfig.provider,
      selection: null,
      warning: 'ollama is reachable but no model is available',
    };
  }

  const prompt = buildRouteMapSelectionPrompt({
    currentNodeId,
    graph,
    observation,
    routeMap,
    task,
  });
  const response = await callOllamaGenerate({
    endpoint: modelConfig.endpoint,
    fetchImpl,
    format: ROUTE_MAP_SELECTION_SCHEMA,
    model,
    prompt,
    timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  const parsed = await parseOrRepairJsonObject({
    endpoint: modelConfig.endpoint,
    fetchImpl,
    format: ROUTE_MAP_SELECTION_SCHEMA,
    model,
    originalPrompt: prompt,
    rawText: response.response,
    timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });

  return {
    available: true,
    jsonRepairAttempted: parsed.repairAttempted,
    jsonRepairSucceeded: parsed.repairSucceeded,
    model,
    provider: modelConfig.provider,
    rawResponseLength: response.response.length,
    selection: parsed.value,
  };
}

export function buildEdgeExtractionPrompt(observation) {
  const snapshotText = observation.snapshot?.text ?? '';
  const lines = (observation.snapshot?.lines ?? []).slice(0, 80).join('\n');
  return [
    'You are a local edge extraction helper for an ecommerce browser agent.',
    'Return only strict JSON. Do not include markdown.',
    'Extract low-risk page facts from the sanitized snapshot.',
    'Never invent counts or statuses. Preserve unknown statuses as visibleUnclassified.',
    '',
    'Required JSON shape:',
    '{',
    '  "pageKeyHint": "string|null",',
    '  "landmarks": [{"kind":"heading|tab|button|textbox|column|text|other","text":"string","confidence":0.0}],',
    '  "summary": {"text":"string","confidence":0.0},',
    '  "warnings": ["string"]',
    '}',
    '',
    `Page URL: ${observation.page?.url ?? ''}`,
    `Page title: ${observation.page?.title ?? ''}`,
    '',
    'Snapshot text:',
    snapshotText.slice(0, 6000),
    '',
    'Snapshot lines:',
    lines.slice(0, 6000),
  ].join('\n');
}

export function buildRouteMapSelectionPrompt({
  currentNodeId,
  graph,
  observation,
  routeMap,
  task,
}) {
  const graphSummary = compactRouteGraphForSelection({ currentNodeId, graph, routeMap });
  const portInput = buildRouteMapSelectionPortInput({
    currentNodeId,
    graph,
    routeMap,
    task,
  });
  return [
    'You are a local edge RouteMap selector for an ecommerce browser agent.',
    'Return only strict JSON. Do not include markdown.',
    'The cloud model remains the task brain and the live BrowserOS snapshot remains authoritative.',
    'Your job is only to select the smallest useful slice of the already-built RouteGraph for the current user task.',
    'Prefer selecting one of candidatePaths when it matches the task; include the path nodes, edges, and same-page state transitions.',
    'Use graph metadata, current page identity, and the user task. Do not invent pages, routes, fields, facts, or task completion criteria.',
    'Do not include raw snapshot text or dynamic business values in your output.',
    'High-risk or write pages may be selected only when directly relevant as confirmation or blocked hints.',
    'If unsure, keep the current page and adjacent safe routes.',
    '',
    'Required JSON shape:',
    '{',
    '  "selectedNodeIds": ["node id from availableNodes"],',
    '  "selectedEdgeIds": ["edge id from availableEdges"],',
    '  "selectedStateTransitionIds": ["state transition id from availableStateTransitions"],',
    '  "intent": "short intent hint or null",',
    '  "reasons": {"nodeOrEdgeId": "short reason"},',
    '  "warnings": ["string"]',
    '}',
    '',
    `User task: ${task ?? ''}`,
    `Current node: ${currentNodeId ?? ''}`,
    `Current page URL: ${observation.page?.url ?? ''}`,
    `Current page title: ${observation.page?.title ?? ''}`,
    '',
    'Available graph metadata:',
    JSON.stringify(graphSummary),
    '',
    'Candidate graph paths:',
    JSON.stringify(portInput.candidatePaths),
  ].join('\n');
}

export function buildEdgeActionProposalPrompt({ allowedIntents = [], observation }) {
  const lines = (observation.snapshot?.lines ?? []).slice(0, 120).join('\n');
  return [
    'You are a local edge action proposal helper for an ecommerce browser agent.',
    'Return only strict JSON. Do not include markdown.',
    'You may only propose one-step read-only navigation clicks.',
    'Never propose save, submit, publish, upload, delete, refund, payment, account, or bulk actions.',
    'If no safe navigation target is visible, return {"proposals":[]}.',
    '',
    'Allowed intents:',
    allowedIntents.length > 0 ? allowedIntents.join(', ') : 'none',
    '',
    'Required JSON shape:',
    '{',
    '  "proposals": [',
    '    {',
    '      "intent": "open_product_manage|open_order_manage|open_logistics_manage",',
    '      "targetText": "visible exact button or link text",',
    '      "element": 123,',
    '      "confidence": 0.0,',
    '      "reason": "short reason"',
    '    }',
    '  ]',
    '}',
    '',
    `Page URL: ${observation.page?.url ?? ''}`,
    `Page title: ${observation.page?.title ?? ''}`,
    '',
    'Sanitized snapshot lines:',
    lines.slice(0, 9000),
  ].join('\n');
}

export function buildEdgeGraphDiscoveryPrompt(observations, options = {}) {
  const validObservationIds = observations
    .map((observation) => observation.observationId)
    .filter(Boolean);
  const existingNodeHints = Array.isArray(options.existingNodeHints)
    ? options.existingNodeHints
    : [];
  const compactObservations = buildCompactGraphObservations(observations);
  const graphEvidence = compactGraphEvidence(options.graphEvidence);
  const targetPath = summarizeTargetPath(options.targetPath);

  return [
    'You are a RouteGraph build brain for an ecommerce browser agent.',
    'Return exactly one JSON object with top-level keys nodes, transitions, notAnswerablePages, warnings.',
    'Do not include prose, markdown fences, comments, trailing commas, or extra top-level keys.',
    'Use only sanitized observations. Never invent pages, counts, actions, routes, or write capabilities.',
    'Your job is to turn observed backend pages and click-produced state changes into a compact route map candidate for runtime planning.',
    targetPath
      ? `Targeted supplement path: ${targetPath}. Prioritize nodes, transitions, and interaction patterns along this path and its child states.`
      : 'No targeted supplement path was provided.',
    'The cloud runtime remains the task brain; this graph is only assistive page identity, routing, evidence, risk, and guard metadata.',
    'If evidence is weak, leave nodes or transitions empty and add a warning instead of guessing.',
    'Prefer one minimal RouteGraph node per stable backend task page.',
    'Use only observationId values from the provided Valid observation IDs list.',
    'Do not create synthetic observation IDs.',
    'Create one node per stable backend task page, not one node per empty/loading state.',
    'Group normal and empty observations with the same pageKey into the same node.',
    'Use path-only URL patterns such as /goods/goods_list, not full origin URLs.',
    'Include every observed path-only URL pattern for each grouped node.',
    'Every node must include sourceObservationIds pointing to the observations that support the node.',
    'Every node must include a small sourceSummary describing what business facts the page can provide, without real values.',
    'For landmarkGroups, prefer pageSpecificLandmarks and pageSpecificSnippets. Do not use only shared shell/navigation text.',
    'Shared shell text includes merchant backend labels, global search boxes, repeated sidebars, account banners, and cross-page links.',
    'Do not output TaskGraph, ActionGraph, or RecoveryGraph. Put only compact hints on the RouteGraph node.',
    'Include observed transitions when graphEvidence proves a click changed page or in-page state.',
    'A transition may be page_navigation, new_page_opened, in_page_state_change, modal_open, modal_close, or no_observable_change.',
    'Every transition must include sourceTransitionIds from Graph evidence when Graph evidence is present.',
    'For in-page state changes, describe the trigger and observed state delta; do not invent a task completion rule.',
    'For in-page state changes, keep fromNodeIdHint and toNodeIdHint on the same node unless evidence proves a modal or distinct route state.',
    'When a recurring in-page pattern is visible on a node, add interactionPatterns to that node instead of hard-coding a category path or form SOP.',
    'Only add interactionPatterns when supported by sourceTransitionIds or repeated visible UI evidence.',
    'interactionPatterns describe UI state mechanics, not task completion criteria or fixed operation recipes.',
    'observedStateOptions in graphEvidence are full state-space observations, including options that were recorded but not clicked; use them as picker/tab/filter/menu evidence, not as separate page nodes.',
    'Write actions, exports, refunds, publishing, recharge, account, and bulk operations are not executable graph nodes.',
    'Permission, login, loading, and route-shell failure pages should usually go in notAnswerablePages, not nodes.',
    'Only put an observation in notAnswerablePages when the page itself shows a failure guard.',
    'Do not downgrade source-ready business pages into notAnswerablePages.',
    'Do not list normal pages in notAnswerablePages just because no failure is present.',
    'If no failure guard is present, return "notAnswerablePages": [].',
    'For nodeIdHint values, use platform.domain.specific_page based on observed URL/title/landmarks. Examples from existing hints are reuse hints only, not a closed list.',
    'Reuse an existing node hint only when the current observation has the same stable task page identity: compatible URL path, title, and page-specific landmarks.',
    'If an observed business page has a distinct URL path or title from every existing hint, create a new nodeIdHint instead of forcing it into a broader existing node.',
    'Do not invent a new namespace when an existing node hint truly covers the same stable task page.',
    'Existing node hints are reuse hints only; do not output a node unless at least one current observation supports it.',
    'Do not output nodes for pages that were not observed in the current input.',
    'When a target path is provided, prefer supplementing the current graph with richer evidence for the target route and its derived same-page states instead of adding duplicate near-equivalent nodes.',
    'If an existing node already covers the same route but the current observation provides stronger route identity, more precise landmarks, or better state evidence, describe the stronger version in the node fields rather than inventing a sibling duplicate.',
    '',
    'Required JSON shape:',
    '{',
    '  "nodes": [',
    '    {',
    '      "nodeIdHint": "platform.domain.page",',
    '      "pageKeyHint": "string",',
    '      "businessDomain": "product|order|logistics_package|after_sale|analytics|review|promotion|settlement|shop_overview|unknown",',
    '      "urlPatterns": ["string"],',
    '      "titleHints": ["string"],',
    '      "landmarkGroups": [["string"]],',
    '      "sourceObservationIds": ["string"],',
    '      "sourceSummary": "short read-only fact source summary, no real business values",',
    '      "interactionPatterns": [',
    '        {',
    '          "patternId": "platform.node.pattern",',
    '          "type": "tabs|filter|pagination|hierarchical_picker|modal|detail_drawer|menu_expansion|other",',
    '          "purpose": "short purpose",',
    '          "scope": "in_page|cross_page|modal",',
    '          "stateChange": "in_page_partial_update|page_navigation|modal_open|modal_close",',
    '          "strategyHints": ["model-facing hint"],',
    '          "progressEvidence": ["visible state-change evidence"],',
    '          "targetStateEvidence": ["visible target-state evidence"]',
    '        }',
    '      ],',
    '      "risk": "read_only|sensitive_readonly|review_required",',
    '      "confidence": 0.0,',
    '      "reason": "short reason"',
    '    }',
    '  ],',
    '  "transitions": [',
    '    {',
    '      "transitionId": "string",',
    '      "type": "page_navigation|new_page_opened|in_page_state_change|modal_open|modal_close|no_observable_change",',
    '      "fromNodeIdHint": "string|null",',
    '      "toNodeIdHint": "string|null",',
    '      "fromObservationId": "string|null",',
    '      "toObservationId": "string|null",',
    '      "trigger": "visible clicked text or action hint",',
    '      "risk": "read_only|review_required|sensitive_readonly",',
    '      "stateDelta": "short observed state delta; empty for plain page navigation",',
    '      "sourceTransitionIds": ["string"],',
    '      "confidence": 0.0,',
    '      "reason": "short reason"',
    '    }',
    '  ],',
    '  "notAnswerablePages": [',
    '    {"observationId":"string","reason":"short reason","confidence":0.0}',
    '  ],',
    '  "warnings": ["string"]',
    '}',
    '',
    'Valid observation IDs:',
    validObservationIds.join(', '),
    '',
    'Existing node hints:',
    existingNodeHints.length > 0 ? JSON.stringify(existingNodeHints) : 'none',
    '',
    'Graph evidence:',
    graphEvidence ? JSON.stringify(graphEvidence) : 'none',
    '',
    'Sanitized observations:',
    JSON.stringify(compactObservations),
  ].join('\n');
}

function compactGraphEvidence(graphEvidence) {
  if (!graphEvidence || typeof graphEvidence !== 'object') {
    return null;
  }
  const transitionEdges = Array.isArray(graphEvidence.transitionEdges)
    ? graphEvidence.transitionEdges
    : [];
  const samplingPlan = graphEvidence.samplingPlan ?? null;
  const observedStateOptions = Array.isArray(graphEvidence.observedStateOptions)
    ? graphEvidence.observedStateOptions
    : [];
  return {
    observedStateOptions: observedStateOptions.slice(0, 80).map((option) => ({
      elementKind: option.elementKind ?? null,
      executionStatus: option.executionStatus ?? null,
      nonExecutionReason: option.nonExecutionReason ?? null,
      observationId: option.observationId ?? null,
      targetText: option.targetText ?? null,
      transitionScope: option.transitionScope ?? null,
      urlPath: option.urlPath ?? null,
    })),
    transitionSummary: graphEvidence.transitionSummary ?? null,
    transitions: transitionEdges.slice(0, 80).map((edge, index) => ({
      transitionId: edge.transitionId ?? `observed-transition-${index + 1}`,
      type: edge.transitionType ?? edge.type ?? 'unknown',
      actualType: edge.actualTransitionType ?? edge.transitionType ?? edge.type ?? 'unknown',
      expectedScope: edge.expectedTransitionScope ?? edge.selected?.transitionScope ?? null,
      verificationMatched: edge.transitionVerification?.matched ?? null,
      fromObservationId: edge.fromObservationId ?? null,
      toObservationId: edge.toObservationId ?? null,
      trigger:
        edge.selected?.targetText ?? edge.selected?.intent ?? edge.selected?.intentHint ?? '',
      risk: edge.selected?.risk ?? null,
      fromUrlPath: edge.signatureDelta?.fromUrlPath ?? edge.parent?.urlPath ?? null,
      toUrlPath: edge.signatureDelta?.toUrlPath ?? edge.child?.urlPath ?? null,
      sameUrlPath: edge.signatureDelta?.sameUrlPath ?? null,
      signatureChanged: edge.signatureDelta?.signatureChanged ?? null,
      addedLandmarks: (edge.signatureDelta?.addedLandmarks ?? []).slice(0, 12),
      removedLandmarks: (edge.signatureDelta?.removedLandmarks ?? []).slice(0, 12),
      verificationEvidence: edge.transitionVerification?.evidence ?? null,
    })),
    sampling: samplingPlan
      ? {
          candidateCount: samplingPlan.candidateCount ?? 0,
          byKind: samplingPlan.byKind ?? {},
          samples: (samplingPlan.samples ?? []).slice(0, 40).map((sample) => ({
            action: sample.action,
            kind: sample.kind,
            observationId: sample.observationId,
            risk: sample.risk,
            status: sample.status,
            targetText: sample.targetText,
          })),
        }
      : null,
  };
}

function buildCompactGraphObservations(observations) {
  const sharedLandmarkTexts = findSharedLandmarkTexts(observations);
  return observations.map((observation) => {
    const pageSpecificLandmarks = compactGraphPageSpecificLandmarks({
      observation,
      sharedLandmarkTexts,
    });
    return {
      landmarks: (observation.landmarks ?? [])
        .map((landmark) => `${landmark.kind}:${landmark.text}`)
        .slice(0, 30),
      observationId: observation.observationId,
      page: {
        pageKey: observation.page?.pageKey,
        title: observation.page?.title,
        url: observation.page?.url,
      },
      pageSpecificLandmarks,
      pageSpecificSnippets: compactGraphPageSpecificSnippets({
        observation,
        pageSpecificLandmarks,
      }),
      snapshotText: (observation.snapshot?.text ?? '').slice(0, 1200),
    };
  });
}

function findSharedLandmarkTexts(observations) {
  const counts = new Map();
  for (const observation of observations) {
    const seenInObservation = new Set();
    for (const landmark of observation.landmarks ?? []) {
      const text = readString(landmark.text);
      if (!text || seenInObservation.has(text)) {
        continue;
      }
      seenInObservation.add(text);
      counts.set(text, (counts.get(text) ?? 0) + 1);
    }
  }

  const threshold = Math.max(2, Math.ceil(observations.length * 0.3));
  return new Set(
    [...counts.entries()].filter(([, count]) => count >= threshold).map(([text]) => text),
  );
}

function compactGraphPageSpecificLandmarks({ observation, sharedLandmarkTexts }) {
  const output = [];
  const seen = new Set();
  for (const [index, landmark] of (observation.landmarks ?? []).entries()) {
    const text = readString(landmark.text);
    if (!text || seen.has(text) || sharedLandmarkTexts.has(text)) {
      continue;
    }
    if (!isLikelyGraphPageContentLandmark(landmark, index)) {
      continue;
    }
    seen.add(text);
    output.push(`${landmark.kind ?? 'other'}:${text}`);
    if (output.length >= 18) {
      break;
    }
  }
  return output;
}

function isLikelyGraphPageContentLandmark(landmark, index) {
  const text = readString(landmark.text);
  const kind = landmark.kind ?? 'other';
  if (!text || kind === 'link') {
    return false;
  }
  if (['column', 'heading', 'tab', 'textbox'].includes(kind)) {
    return true;
  }
  if (['button', 'text', 'other'].includes(kind) && index >= 30) {
    return true;
  }
  return /数据|数量|金额|状态|搜索|筛选|待处理|待商家|评价|访客|浏览|转化|订单|商品|售后|退款|物流|今日|昨日|近\d+日/u.test(
    text,
  );
}

function compactGraphPageSpecificSnippets({ observation, pageSpecificLandmarks }) {
  const text = readString(observation.snapshot?.text).replace(/\s+/g, ' ').trim();
  if (!text) {
    return [];
  }
  const terms = pageSpecificLandmarks
    .map((entry) => entry.split(':').slice(1).join(':'))
    .filter(Boolean)
    .slice(0, 8);
  const snippets = [];
  const seen = new Set();
  for (const term of terms) {
    const index = text.indexOf(term);
    if (index < 0) {
      continue;
    }
    const snippet = text.slice(Math.max(0, index - 100), index + term.length + 180).trim();
    const key = snippet.slice(0, 120);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    snippets.push(snippet);
    if (snippets.length >= 6) {
      break;
    }
  }
  return snippets;
}

function compactRouteGraphForSelection({ currentNodeId, graph, routeMap }) {
  const currentRelatedNodeIds = new Set(
    [
      currentNodeId,
      ...(routeMap?.relevantPages ?? []).map((page) => page.nodeId),
      ...(routeMap?.routeCandidates ?? []).flatMap((route) => [route.from, route.to]),
    ].filter(Boolean),
  );
  const currentRelatedEdgeIds = new Set(
    (routeMap?.routeCandidates ?? []).map((route) => route.edgeId).filter(Boolean),
  );

  return {
    availableNodes: (graph.nodes ?? []).map((node) => ({
      nodeId: node.nodeId,
      displayName: node.displayName,
      businessDomain: node.businessDomain ?? null,
      risk: node.risk ?? null,
      fields: (node.fields ?? []).slice(0, 12),
      supportedActions: (node.supportedActions ?? []).slice(0, 12),
      hasInformationSource: (graph.informationSources ?? []).some(
        (source) => source.pageNode === node.nodeId,
      ),
      hasInteractionPatterns: Array.isArray(node.interactionPatterns)
        ? node.interactionPatterns.length > 0
        : false,
      hasStateTransitions: (graph.stateTransitions ?? []).some(
        (transition) => transition.nodeId === node.nodeId,
      ),
      currentRelated: currentRelatedNodeIds.has(node.nodeId),
    })),
    availableEdges: (graph.edges ?? []).map((edge) => ({
      edgeId: edge.edgeId,
      from: edge.from,
      to: edge.to,
      action: edge.action,
      targetHint: edge.targetHint ?? null,
      risk: edge.risk ?? null,
      currentRelated:
        edge.from === currentNodeId ||
        edge.to === currentNodeId ||
        currentRelatedEdgeIds.has(edge.edgeId),
    })),
    availableStateTransitions: (graph.stateTransitions ?? []).map((transition) => ({
      transitionId: transition.transitionId,
      nodeId: transition.nodeId,
      trigger: transition.trigger,
      type: transition.type,
      targetState: transition.targetState,
      risk: transition.risk ?? null,
      currentRelated: currentRelatedNodeIds.has(transition.nodeId),
    })),
  };
}

export function buildEdgeNavigationDiscoveryPrompt(observation, options = {}) {
  const explorationProfile = options.explorationProfile === 'broad' ? 'broad' : 'focused';
  const candidates = buildNavigationPromptCandidates(observation);
  const navigationContext = summarizeNavigationContext(options.navigationContext);
  const targetPath = summarizeTargetPath(navigationContext.targetPath);
  return [
    'You are a navigation discovery helper for an ecommerce PageGraph skill.',
    'Return only strict JSON. Do not include markdown.',
    'Your responsibility is to discover page-transition entrances and same-page state-changing controls from the current BrowserOS snapshot.',
    'DOM evidence, when present, is compact supplemental evidence extracted from the page HTML. Use href/tag/role/aria/region/hints/prediction to distinguish route links, shell navigation, main-content controls, tabs, menus, filters, pagination, disabled/current entries, and modal/state controls.',
    'DOM hints are semantic tokens distilled from class/id/role/data-testid/visible text and nearby parent containers. They are not raw CSS classes. Examples: sidebar/nav/header means shared shell; main/table/form/filter/sort/pagination/category/picker/tab means current business content; modal/drawer/dropdown means overlay or expandable state.',
    'BrowserOS snapshot element ids remain the execution authority. DOM evidence is only for judgment; do not invent ids from DOM-only entries.',
    'Element id and visible text must match the same Visible clickable candidate line. If you intend targetText X, choose the id on the line whose text is X; never pair text from one line with an id from another line.',
    'The local crawler, not you, stores candidates, deduplicates states, replays paths, queues traversal, clicks entries one by one, and decides when the graph frontier is exhausted.',
    'Classify visible clickable entries from the provided candidate list. Do not invent invisible entries or element ids.',
    'This is a classification and graph-evidence collection task. Do not omit a visible useful entry merely because you think the local crawler may choose not to click it. Use shadow to record useful-but-not-prioritized entries.',
    'If Visible clickable candidates is non-empty, candidates should normally be non-empty too. Return an empty candidates array only when every visible candidate is pure noise, disabled/current-only, or unsafe with no graph value; explain that in warnings.',
    'The goal is page discovery and state-flow graph construction, not task completion or business action execution.',
    'Dialog, drawer, popup, announcement, onboarding, recommendation, and other overlay entries are cleanup surfaces, not graph traversal targets. Record them as shadow/low_value_shadow or record_boundary when visible; do not mark modal_control as auto_explore.',
    `Exploration profile: ${explorationProfile}.`,
    explorationProfile === 'broad'
      ? 'In broad profile, discover broadly: mark page routes, route-like menu entries, tabs, filters, sorting, pagination, hierarchical pickers, and menu expansions that can help build the graph. Do not explore overlays or modal/drawer entrances.'
      : 'In focused profile, stay conservative: use shadow for uncertain entries and keep blocked boundaries record_only.',
    'Opening a page or form is navigation_readonly when it only enters a route for observation. Examples: 发布新商品, 发布商品, 上架商品, 价格管理, 极速退款 can be auto_explore or shadow if the expected click only opens a page or state.',
    'Blocked boundary applies to executing a write, not entering its page: save, submit, confirm, final publish, delete, refund confirmation, ship confirmation, recharge/payment confirmation, export/download, auth/account/security change, upload, batch/bulk execution, or any final business mutation must be record_only.',
    explorationProfile === 'broad'
      ? 'Use shadow for repeated sidebars, current-page highlights, generic footer links, search/reset/query controls, purely informational text, or entries whose click target is unlikely to change page/state from the current snapshot.'
      : 'If uncertain, use shadow.',
    'For each useful candidate, set candidateClass: shell_route for shared sidebar/header/global navigation route entries; main_route for main-content route/detail/form entrances; state_control for tabs/categories/filters/sorting/pagination/menu expansion/same-page picker options; modal_control for dialog/drawer/overlay entrances or dismissals that should be cleaned up rather than explored; record_boundary for write/export/payment/auth/final-submit boundaries; low_value_shadow for useful visible entries that should be recorded but not recursively explored.',
    'For auto_explore, include a reason with the expected observable change. If a visible safe entry may open a business page, change current-page state, expand a non-overlay menu, paginate/sort/filter, include it as auto_explore even when transitionScope is uncertain. If it opens or belongs to a modal/drawer/overlay, use shadow or record_only instead.',
    'Use only element ids from Visible clickable candidates.',
    'If an id/text pair is ambiguous, prefer returning the candidate line exactly as shown or use shadow with a warning; mismatched id/text pairs are discarded by the local crawler.',
    'For transitionScope, provide only your best semantic prediction: cross_page when href/path/menu semantics suggest route/page navigation; in_page for tabs, categories, sorting, filtering, pagination, same-URL picker/menu expansion, or state changes; modal for dialog/drawer overlays that should not be traversed; unknown only when evidence is weak.',
    'Also set expectedOutcome as one concise phrase such as "route:/goods/category", "same_page:category_level_change", "same_page:filter_menu_expands", "shadow:overlay_cleanup", "record_only:final_submit", or "shadow:shared_sidebar_recorded".',
    'The local crawler treats transitionScope as a prediction only. It puts every safe auto_explore candidate into one outcome-probe DFS queue, clicks it from its source state, then records the actual outcome as page_transition, same-page state, modal, or no observable change.',
    'For same-page states, include visible safe state entries that may reveal useful graph state as auto_explore. For large homogeneous sibling groups, keep the entries recordable but mark their shared interactionCluster so the local crawler can sample representative options instead of spending the whole budget on every sibling.',
    'When several candidates share the same parent structure and role, add interactionCluster with type hierarchical_picker, filter, sort, pagination, tab_group, option_group, or repeated_detail; use the same short key for siblings in that group, for example product_category_picker, review_star_filter, date_range_filter, or page_number_picker.',
    'When State discovery focus is present, follow it strictly: it tells you what page/state the local crawler just entered and which local sub-states should be discovered next.',
    'For a local-state discovery pass, do not classify shared sidebar/global navigation/header/account/help controls as in_page auto. Use candidateClass shell_route and action shadow for those shell controls unless they are a distinct main-content route entry.',
    'If the previous transition just entered a business page, prefer main-region tabs/categories/filters/pagination/menus/modal or drawer entries. Put shared shell navigation such as brand/home/sidebar/account/help into shadow unless it is the only clear route from the current page.',
    'Shared sidebars and global navigation are still graph evidence: record them as shell_route. On the home/hub page, safe shell_route entries can be auto_explore because they seed global route coverage. On non-home pages, repeated shell_route entries should usually be shadow, while main_route/state_control in the current page body should be considered for auto_explore. modal_control should not be auto_explore.',
    'Optimize for graph recall and planning value. Mark visible safe route/state entries that help planning; use shadow only for entries whose main value is purely informational text, current-page highlight, shell chrome, search/reset/query controls, or obvious duplicate labels already represented in the same snapshot.',
    'Do not drop safe business entries because there are many entries. The local crawler will decide traversal order and budget.',
    'Dead-end and low-value pages should not expand recursively. If the current page is mainly help/tutorial/download/install guide, marketing article, announcement, documentation, external onboarding, empty result tips, or a generic success/error/info page, record useful visible entries as shadow and avoid auto_explore except for one safe close/back/tab state that reveals the original business UI.',
    'Do not continue crawling inside pages whose links mostly lead to more articles, help docs, client downloads, ads, training courses, repeated recommendations, or unrelated account/onboarding flows. The graph only needs to know that this page/state exists and how it was reached.',
    'Treat support/service/supervision/diagnostic pages as low-planning-value unless they expose a distinct operational table or form. Examples include official customer service, complaint or appeal guidance, experience/score diagnosis, refund/shipment supervision topic pages, and rule explanation pages.',
    'On low-planning-value pages with many topic tabs such as consumer experience, delayed shipment, false shipment, false tracking, appeal, FAQ, or rules, mark safe visible tabs/states as auto_explore if they are part of the current business UI; local outcome verification will stop repeated no-change branches.',
    'For large homogeneous groups with the same role and repeated structure, such as product categories, filters, sort choices, pagination, table rows, cards, or repeated detail links, do not hide safe entries only because there are many. Use shadow only when the entry is visibly the same current selection, disabled, purely informational, or an obvious duplicate within this snapshot.',
    'If many siblings differ by label, still record them with the same interactionCluster key. Use auto_explore for safe clickable siblings that may reveal a different state/depth/route/modal; the local crawler will choose representative samples and record the remaining siblings as homogeneous state evidence.',
    'Return every candidate that is worth recording as auto_explore, record_only, or shadow. Omit only entries that are genuinely ignore-level noise.',
    'Include stable navigation/menu/tab/state entries before dynamic content cards such as "去查看" or "查看更多" when deciding action priority, but do not drop stable business entries.',
    '',
    'Required JSON shape:',
    '{',
    '  "candidates": [',
    '    {',
    '      "targetText": "visible exact text",',
    '      "element": 123,',
    '      "action": "auto_explore|record_only|shadow",',
    '      "risk": "navigation_readonly|navigation_sensitive_readonly|high_risk_action|unknown",',
    '      "businessDomain": "product|order|logistics_package|analytics|after_sale|review|promotion|shop_overview|settlement|unknown",',
    '      "intentHint": "open_page_hint",',
    '      "transitionScope": "in_page|cross_page|modal|unknown",',
    '      "candidateClass": "shell_route|main_route|state_control|modal_control|record_boundary|low_value_shadow|unknown",',
    '      "expectedOutcome": "short predicted outcome for graph memory",',
    '      "interactionCluster": {"type":"hierarchical_picker|filter|sort|pagination|tab_group|option_group|repeated_detail|none","key":"stable sibling group key","samplingHint":"sample|explore_all"},',
    '      "confidence": 0.0,',
    '      "reason": "short reason"',
    '    }',
    '  ],',
    '  "warnings": ["string"]',
    '}',
    '',
    `Page URL: ${observation.page?.url ?? ''}`,
    `Page title: ${observation.page?.title ?? ''}`,
    `Target path: ${targetPath ?? ''}`,
    `Previous page URL: ${navigationContext.previousUrl ?? ''}`,
    `Previous page title: ${navigationContext.previousTitle ?? ''}`,
    `Entered by: ${navigationContext.enteredBy ?? ''}`,
    `Entered target: ${navigationContext.enteredTargetText ?? ''}`,
    `Entered transition scope: ${navigationContext.enteredTransitionScope ?? ''}`,
    `Actual previous transition type: ${navigationContext.actualTransitionType ?? ''}`,
    `Actual previous transition kind: ${navigationContext.actualTransitionKind ?? ''}`,
    `Entered business domain: ${navigationContext.enteredBusinessDomain ?? ''}`,
    `Current page focus: ${navigationContext.currentPageFocus ?? ''}`,
    `State discovery focus: ${navigationContext.stateDiscoveryFocus ?? ''}`,
    `Transition evidence: ${navigationContext.transitionEvidence ? JSON.stringify(navigationContext.transitionEvidence) : ''}`,
    `Page memory brief: ${navigationContext.pageMemoryBrief ? JSON.stringify(navigationContext.pageMemoryBrief) : ''}`,
    '',
    `Visible clickable candidates (${candidates.length} candidates; snapshot element count ${extractSnapshotElements(observation).length}):`,
    candidates.map((candidate) => formatPromptCandidateLine(candidate, observation)).join('\n'),
  ].join('\n');
}

function summarizeTargetPath(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim();
  return text.length > 0 ? text.slice(0, 120) : null;
}

export function buildEdgeNavigationIdSelectionPrompt(observation, options = {}) {
  const explorationProfile = options.explorationProfile === 'broad' ? 'broad' : 'focused';
  const batch = Array.isArray(options.batch) ? options.batch : buildLocalNavigationPromptCandidates(observation);
  const batchIndex = Number.isInteger(options.batchIndex) ? options.batchIndex : 0;
  const batchCount = Number.isInteger(options.batchCount) ? options.batchCount : 1;
  const navigationContext = summarizeNavigationContext(options.navigationContext);
  const targetPath = summarizeTargetPath(navigationContext.targetPath);
  return [
    '你是电商后台 PageGraph 的导航候选选择器。',
    '只返回一个严格 JSON 对象，不要 markdown，不要解释。',
    '你的任务只是在本批候选里选择元素 ID；本地遍历算法会负责排队、点击、回放、去重和记录证据。',
    `探索模式: ${explorationProfile}.`,
    'auto: 值得点击探索，预期会打开新页面、切换 tab/筛选/排序/分页、展开菜单，或出现弹窗/抽屉等可观察状态变化。',
    '本地遍历不依赖你预判 cross_page/in_page/modal 来分队列：所有安全 auto 都会进入统一 outcome-probe DFS 队列；本地点击后按真实结果记录为页面跳转、同页状态、弹窗/抽屉或无变化。',
    'transitionScope 只是你的语义预测，帮助构图解释；它不会决定本地是否点击或放入哪个队列。',
    '虽然本接口只输出 ID 数组，你仍要按同一语义判断：shell_route 是侧边栏/顶部/全局导航入口，main_route 是主体区页面/详情/表单入口，state_control 是 tab/分类/筛选/排序/分页/菜单展开，modal_control 是弹窗/抽屉入口，record_boundary 是写入/导出/支付/最终提交边界。',
    '不要用空数组表达“不点击”。有图谱价值但不应立即点击的候选放 shadow；危险边界放 recordOnly；只有纯噪声才 ignore。',
    '同页状态里，只要是安全、可见、可能产生有用页面状态的 tab/分类/筛选/排序/分页/菜单/弹窗入口，就放进 auto；大量同质 sibling 不要自行漏报，本地会按结构簇做代表抽样，并在确认重复或无变化后自动抑制。',
    'shadow: 看起来可记录，但当前页点击价值低、重复、只是当前页高亮、纯信息、搜索/重置/查询控件，或变化不确定。',
    'recordOnly: 保存、提交、发布、删除、退款、发货、充值、提现、授权、上传、导出、批量操作等写操作或危险边界。',
    'ignore: 明显不是导航/状态入口的元素。',
    '如果上一跳刚进入一个业务页，优先 auto 当前页主体区域(main)内真正有规划价值的 tab、分类、菜单、筛选、分页、抽屉/弹窗入口；顶部品牌、全局搜索、账号、侧边栏、教程下载等共享外壳(shell)优先 shadow，除非它是当前唯一明确入口。',
    '如果下面的 State discovery focus 非空，严格按它判断：它说明本地刚进入了哪个页面/状态，以及这轮应该抓哪些当前页主体区子状态。',
    '如果这是同页状态采样后的观察轮，不要把共享侧边栏、顶部导航、账号、帮助、品牌入口误判为当前页 in_page auto；这些外壳控件优先 shadow，除非它们是主体区域里的明确新页面入口。',
    '如果当前页主要是帮助教程、客户端下载/安装、营销文章、公告、课程、空结果提示、成功/失败/说明页，说明它更像无意义的死胡同页面：记录可见入口为 shadow 即可，不要继续 auto 深挖二级文章、下载、广告、推荐、课程或无关账号/入驻流程。',
    '客服/帮助/督导/诊断/规则说明/申诉指引/体验分说明这类页面通常只有低规划价值，除非出现明确的业务表格、表单或可操作管理页，否则不要递归深挖。',
    '在低规划价值页面里，如果主题 tab 仍属于当前业务 UI 且点击安全，可以放进 auto；本地会在点击后用真实无变化/重复结果停止同质分支。',
    '如果本批里有大量同质元素，例如同一层级的商品分类、筛选项、排序项、分页、表格行、卡片、详情链接，不要因为数量多就漏报安全候选；本地会按同源、同区域、同角色、同预期状态变化抽样。只有当前高亮、禁用、纯信息、或本批内明显重复的项才用 shadow。',
    '只能使用本批列表中的 ID。不要编造 ID。列表外 ID 会被丢弃。',
    'ID 和文本必须来自同一行候选；不要把某一行的文字配到另一行的 ID。若不确定，按候选原文返回 shadow 并写 warning。',
    '如果候选带有 dom={...}，它是从页面 HTML 提炼的补充证据。用 href/tag/role/aria/region/hints/predicts 判断它更像页面跳转、主体区同页状态、筛选/分页/分类/tab、弹窗/抽屉、禁用/当前项，还是共享外壳导航。',
    'hints 是从 class/id/role/data-testid/可见文本/父容器提炼的语义 token，不是原始 CSS class。sidebar/nav/header 表示共享外壳；main/table/form/filter/sort/pagination/category/picker/tab 表示当前业务内容；modal/drawer/dropdown 表示弹窗、抽屉或展开状态。',
    '真正可执行的仍然是 BrowserOS snapshot ID；DOM 证据只帮助判断，不要根据 DOM 单独编造 ID。',
    '',
    'JSON 形状:',
    '{"auto":[123],"shadow":[456],"recordOnly":[789],"ignore":[],"warnings":[]}',
    '',
    `Page URL: ${observation.page?.url ?? ''}`,
    `Page title: ${observation.page?.title ?? ''}`,
    `Target path: ${targetPath ?? ''}`,
    `Previous page URL: ${navigationContext.previousUrl ?? ''}`,
    `Previous page title: ${navigationContext.previousTitle ?? ''}`,
    `Entered by: ${navigationContext.enteredBy ?? ''}`,
    `Entered target: ${navigationContext.enteredTargetText ?? ''}`,
    `Entered transition scope: ${navigationContext.enteredTransitionScope ?? ''}`,
    `Actual previous transition type: ${navigationContext.actualTransitionType ?? ''}`,
    `Actual previous transition kind: ${navigationContext.actualTransitionKind ?? ''}`,
    `Entered business domain: ${navigationContext.enteredBusinessDomain ?? ''}`,
    `Current page focus: ${navigationContext.currentPageFocus ?? ''}`,
    `State discovery focus: ${navigationContext.stateDiscoveryFocus ?? ''}`,
    `Transition evidence: ${navigationContext.transitionEvidence ? JSON.stringify(navigationContext.transitionEvidence) : ''}`,
    `Page memory brief: ${navigationContext.pageMemoryBrief ? JSON.stringify(navigationContext.pageMemoryBrief) : ''}`,
    `Batch: ${batchIndex + 1}/${batchCount}`,
    '',
    '本批可点击候选:',
    batch.map((candidate) => formatPromptCandidateLine(candidate, observation)).join('\n'),
  ].join('\n');
}

async function probeOllama({ endpoint, fetchImpl, timeoutMs }) {
  try {
    const response = await fetchWithTimeout(`${endpoint}/api/tags`, {
      fetchImpl,
      timeoutMs,
    });
    if (!response.ok) {
      return {
        available: false,
        endpoint,
        model: null,
        provider: 'ollama',
      };
    }

    const payload = await response.json();
    const models = Array.isArray(payload.models) ? payload.models : [];
    const preferred =
      models.find((model) => /8b/i.test(model.name ?? model.model ?? '')) ?? models[0] ?? null;

    return {
      available: preferred !== null,
      endpoint,
      model: preferred?.name ?? preferred?.model ?? null,
      models: models.map((model) => ({
        name: model.name ?? model.model,
        size: model.size,
        parameterSize: model.details?.parameter_size,
      })),
      provider: 'ollama',
    };
  } catch {
    return {
      available: false,
      endpoint,
      model: null,
      provider: 'ollama',
    };
  }
}

async function callOllamaGenerate({
  endpoint,
  fetchImpl = fetch,
  format = 'json',
  model,
  numPredict,
  prompt,
  timeoutMs,
}) {
  const response = await fetchWithTimeout(`${endpoint}/api/generate`, {
    body: JSON.stringify({
      format,
      model,
      prompt,
      stream: false,
      options: {
        ...(Number.isInteger(numPredict) && numPredict > 0 ? { num_predict: numPredict } : {}),
        temperature: 0,
      },
    }),
    fetchImpl,
    headers: {
      'content-type': 'application/json',
    },
    method: 'POST',
    timeoutMs,
  });

  if (!response.ok) {
    throw new Error(`ollama generate failed: HTTP ${response.status}`);
  }

  return response.json();
}

async function parseOrRepairJsonObject({
  endpoint,
  fetchImpl = fetch,
  format,
  model,
  numPredict,
  originalPrompt,
  rawText,
  timeoutMs,
}) {
  try {
    return {
      value: parseJsonObject(rawText),
      repairAttempted: false,
      repairSucceeded: false,
    };
  } catch (parseError) {
    const repair = await callOllamaGenerate({
      endpoint,
      fetchImpl,
      format,
      model,
      numPredict: numPredict ?? JSON_REPAIR_NUM_PREDICT,
      prompt: buildJsonRepairPrompt({
        parseError,
        rawText,
        schema: format,
        originalPrompt,
      }),
      timeoutMs,
    });
    try {
      return {
        value: parseJsonObject(repair.response),
        repairAttempted: true,
        repairSucceeded: true,
      };
    } catch (repairError) {
      throw new Error(
        `local edge model JSON repair failed: ${
          repairError instanceof Error ? repairError.message : String(repairError)
        }`,
      );
    }
  }
}

function buildJsonRepairPrompt({ parseError, rawText, schema, originalPrompt }) {
  return [
    'Repair the local model output into one strict JSON object.',
    'Return only JSON. Do not include markdown, prose, comments, or trailing commas.',
    'Do not add new semantic facts, candidates, pages, transitions, or ids.',
    'Only preserve and normalize information already present in the broken output.',
    'If a required array is missing, use an empty array. If warnings are missing, use an empty array.',
    '',
    `Parse error: ${parseError instanceof Error ? parseError.message : String(parseError)}`,
    '',
    'Required JSON schema:',
    JSON.stringify(schema),
    '',
    'Original task prompt excerpt:',
    String(originalPrompt ?? '').slice(0, 2000),
    '',
    'Broken output:',
    String(rawText ?? '').slice(0, 12000),
  ].join('\n');
}

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    return await options.fetchImpl(url, {
      body: options.body,
      headers: options.headers,
      method: options.method,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export function buildNavigationPromptCandidates(observation) {
  const pageContext = buildNavigationPromptPageContext(observation);
  return extractSnapshotElements(observation)
    .map((element) => ({
      ...element,
      pageContext,
      region: classifyPromptCandidateRegion({ element, observation }),
      text: compactPromptText(element.text),
    }))
    .filter((element) => element.text.length > 0)
    .sort(compareNavigationPromptElements);
}

export function buildLocalNavigationPromptCandidates(observation) {
  const pageContext = buildNavigationPromptPageContext(observation);
  return extractSnapshotElements(observation)
    .map((element) => ({
      ...element,
      pageContext,
      region: classifyPromptCandidateRegion({ element, observation }),
      text: compactPromptText(element.text),
    }))
    .filter((element) => element.text.length > 0)
    .sort((left, right) => left.lineIndex - right.lineIndex);
}

function classifyPromptCandidateRegion({ element, observation }) {
  const domRegion = normalizeDomRegion(element.dom?.region);
  if (domRegion) {
    return domRegion;
  }
  const domHints = Array.isArray(element.dom?.semanticHints) ? element.dom.semanticHints : [];
  if (hasAnyDomHint(domHints, ['modal', 'drawer'])) {
    return 'modal';
  }
  if (hasAnyDomHint(domHints, ['sidebar', 'nav', 'header'])) {
    return 'shell';
  }
  if (
    hasAnyDomHint(domHints, [
      'main',
      'table',
      'form',
      'filter',
      'sort',
      'pagination',
      'category',
      'picker',
      'tab',
      'toolbar',
    ])
  ) {
    return 'main';
  }
  const urlPath = safeUrlPath(observation.page?.url);
  const title = String(observation.page?.title ?? '');
  if (isLikelyHubPage({ title, urlPath })) {
    return 'main';
  }
  if (element.lineIndex >= 120) {
    return 'main';
  }
  if (isLikelyShellNavigationText(element.text)) {
    return 'shell';
  }
  return 'main';
}

function candidatePromptRegion(candidate, observation) {
  const domRegion = normalizeDomRegion(candidate?.dom?.region);
  if (domRegion) {
    return domRegion;
  }
  if (candidate?.region === 'main' || candidate?.region === 'shell' || candidate?.region === 'modal') {
    return candidate.region;
  }
  return classifyPromptCandidateRegion({ element: candidate, observation });
}

function formatPromptCandidateLine(candidate, observation) {
  return `[${candidate.element}] ${candidate.kind} ${candidatePromptRegion(
    candidate,
    observation,
  )} "${candidate.text}"${formatDomEvidenceForPrompt(candidate.dom)}`;
}

function isLikelyHubPage({ title, urlPath }) {
  const normalizedPath = String(urlPath ?? '').replace(/\/+$/g, '');
  return normalizedPath === '/home' || title === '首页';
}

function isLikelyShellNavigationText(text) {
  const value = String(text ?? '').trim();
  if (!value) {
    return false;
  }
  return /商家后台|搜索功能|订单|商品|课程|规则|帮助|服务|账号|店铺|退出|教程|客户端|签约入驻|前往报名/u.test(
    value,
  );
}

function normalizeDomRegion(region) {
  const value = String(region ?? '').trim().toLowerCase();
  return value === 'shell' || value === 'main' || value === 'modal' ? value : null;
}

function hasAnyDomHint(hints, values) {
  const set = new Set(
    (Array.isArray(hints) ? hints : [])
      .map((hint) => String(hint ?? '').trim().toLowerCase())
      .filter((hint) => hint.length > 0),
  );
  return values.some((value) => set.has(value));
}

export function chunkArray(values, size) {
  const chunks = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
}

export function normalizeNavigationIdSelection(value, batch) {
  const allowedIds = new Set(batch.map((candidate) => candidate.element));
  const warnings = [];
  const selection = {
    auto: normalizeElementIdList(value?.auto, allowedIds, warnings, 'auto'),
    shadow: normalizeElementIdList(value?.shadow, allowedIds, warnings, 'shadow'),
    recordOnly: normalizeElementIdList(
      value?.recordOnly ?? value?.record_only,
      allowedIds,
      warnings,
      'recordOnly',
    ),
    ignore: normalizeElementIdList(value?.ignore, allowedIds, warnings, 'ignore'),
    warnings: Array.isArray(value?.warnings)
      ? value.warnings.filter((warning) => typeof warning === 'string' && warning.trim()).map((warning) => warning.trim())
      : [],
  };
  selection.warnings.push(...warnings);
  return selection;
}

function normalizeElementIdList(value, allowedIds, warnings, fieldName) {
  if (!Array.isArray(value)) {
    return [];
  }
  const ids = [];
  for (const entry of value) {
    const id =
      Number.isInteger(entry) || (typeof entry === 'string' && /^\d+$/.test(entry.trim()))
        ? Number(entry)
        : null;
    if (!Number.isInteger(id)) {
      warnings.push(`${fieldName} contains a non-integer id`);
      continue;
    }
    if (!allowedIds.has(id)) {
      warnings.push(`${fieldName} contains an id outside this batch: ${id}`);
      continue;
    }
    if (!ids.includes(id)) {
      ids.push(id);
    }
  }
  return ids;
}

export function appendUniqueIds(target, ids) {
  for (const id of ids) {
    if (!target.includes(id)) {
      target.push(id);
    }
  }
}

export function buildNavigationSelectionProposals({ elementById, selected }) {
  const proposals = [];
  const seen = new Set();
  appendNavigationSelectionProposals({
    action: 'auto_explore',
    confidence: 0.84,
    elementById,
    ids: selected.auto,
    proposals,
    reason: 'local model selected this element id for staged exploration',
    risk: 'navigation_readonly',
    seen,
  });
  appendNavigationSelectionProposals({
    action: 'record_only',
    confidence: 0.9,
    elementById,
    ids: selected.recordOnly,
    proposals,
    reason: 'local model marked this element id as a record-only boundary',
    risk: 'high_risk_action',
    seen,
  });
  appendNavigationSelectionProposals({
    action: 'shadow',
    confidence: 0.58,
    elementById,
    ids: selected.shadow,
    proposals,
    reason: 'local model recorded this element id without prioritizing exploration',
    risk: 'navigation_readonly',
    seen,
  });
  appendNavigationSelectionProposals({
    action: 'ignore',
    confidence: 0.4,
    elementById,
    ids: selected.ignore,
    proposals,
    reason: 'local model ignored this element id for navigation discovery',
    risk: 'unknown',
    seen,
  });
  return proposals;
}

function appendNavigationSelectionProposals({
  action,
  confidence,
  elementById,
  ids,
  proposals,
  reason,
  risk,
  seen,
}) {
  for (const id of ids) {
    if (seen.has(id)) {
      continue;
    }
    const element = elementById.get(id);
    if (!element) {
      continue;
    }
    seen.add(id);
    proposals.push({
      action,
      businessDomain: 'unknown',
      confidence,
      element: id,
      intentHint: 'model_selected_navigation_candidate',
      reason,
      risk,
      targetText: element.text,
      transitionScope: 'unknown',
    });
  }
}

function compareNavigationPromptElements(left, right) {
  const scoreDelta = scoreNavigationPromptElement(right) - scoreNavigationPromptElement(left);
  if (scoreDelta !== 0) {
    return scoreDelta;
  }
  return left.lineIndex - right.lineIndex;
}

function scoreNavigationPromptElement(element) {
  let score = 0;
  if (element.kind === 'menuitem' || element.kind === 'tab') {
    score += 8;
  } else if (element.kind === 'link' || element.kind === 'button') {
    score += 6;
  } else if (element.kind === 'text') {
    score += 3;
  }
  if (
    /首页|商品|订单|物流|发货|售后|评价|数据|营销|推广|工具|服务|活动|机会|权益/u.test(element.text)
  ) {
    score += 4;
  }
  if (element.snapshotSection === 'cursor_interactive') {
    score += 5;
  }
  if (isHighValueCategoryPromptCandidate(element)) {
    score += 10;
  }
  if (/选择分类|搜索分类|类目|分类|筛选|排序|分页|下一页|上一页|综合|最新|价格|销量|热度/u.test(element.text)) {
    score += 4;
  }
  if (/保存|提交|发布|退款|充值|提现|导出|授权|认证|开播|上传|删除|批量/u.test(element.text)) {
    score -= 3;
  }
  if (/去查看|查看更多|查看全部|去看看/u.test(element.text)) {
    score -= 5;
  }
  if (/客户端|下载|安装教程|账号信息|店铺信息|退出当前账号|签约入驻|前往报名|跨境|团购|网格仓|服务站/u.test(element.text)) {
    score -= 7;
  }
  if (/[0-9０-９]+(?:\.[0-9]+)?\s*%/u.test(element.text)) {
    score -= 4;
  }
  if (element.text.length > 32) {
    score -= 6;
  }
  if (element.lineIndex < 120) {
    score += 1;
  }
  return score;
}

function buildNavigationPromptPageContext(observation) {
  return {
    categoryPicker: isCategoryPickerPromptContext(observation),
    urlPath: safeUrlPath(observation?.page?.url),
  };
}

function isCategoryPickerPromptContext(observation) {
  const text = `${safeUrlPath(observation?.page?.url) ?? ''} ${observation?.snapshot?.text ?? ''}`;
  return /\/goods\/category|选择分类|搜索分类|商品类目|发布该类商品|category/u.test(text);
}

function isHighValueCategoryPromptCandidate(element) {
  const text = String(element?.text ?? '').trim();
  if (!element?.pageContext?.categoryPicker || element.snapshotSection !== 'cursor_interactive') {
    return false;
  }
  if (element.kind !== 'clickable' && element.kind !== 'text') {
    return false;
  }
  if (text.length < 2 || text.length > 24) {
    return false;
  }
  if (
    /请选择|选择分类|清空|修改主营类目|确认|发布|搜索|攻略|教程|客服|规则|账号|店铺|退出|客户端|下载|安装|商机|入驻|报名|跨境|团购|网格仓|服务站|插件|app|windows|mac/u.test(
      text,
    )
  ) {
    return false;
  }
  if (/^[\d\s.%-]+$/u.test(text)) {
    return false;
  }
  return true;
}

function compactPromptText(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function summarizeNavigationContext(context) {
  return {
    actualTransitionKind:
      typeof context?.actualTransitionKind === 'string' ? context.actualTransitionKind : null,
    actualTransitionType:
      typeof context?.actualTransitionType === 'string' ? context.actualTransitionType : null,
    previousUrl: typeof context?.previousUrl === 'string' ? context.previousUrl : null,
    previousTitle: typeof context?.previousTitle === 'string' ? context.previousTitle : null,
    previousObservationId:
      typeof context?.previousObservationId === 'string' ? context.previousObservationId : null,
    enteredBy: typeof context?.enteredBy === 'string' ? context.enteredBy : null,
    enteredBusinessDomain:
      typeof context?.enteredBusinessDomain === 'string' ? context.enteredBusinessDomain : null,
    enteredTargetText:
      typeof context?.enteredTargetText === 'string' ? context.enteredTargetText : null,
    enteredTransitionScope:
      typeof context?.enteredTransitionScope === 'string' ? context.enteredTransitionScope : null,
    targetPath: typeof context?.targetPath === 'string' ? context.targetPath : null,
    currentPageFocus:
      typeof context?.currentPageFocus === 'string' ? context.currentPageFocus : null,
    stateDiscoveryFocus:
      typeof context?.stateDiscoveryFocus === 'string' ? context.stateDiscoveryFocus : null,
    transitionEvidence:
      context?.transitionEvidence && typeof context.transitionEvidence === 'object'
        ? {
            expectedScope:
              typeof context.transitionEvidence.expectedScope === 'string'
                ? context.transitionEvidence.expectedScope
                : null,
            matched:
              typeof context.transitionEvidence.matched === 'boolean'
                ? context.transitionEvidence.matched
                : null,
            sameUrlPath:
              typeof context.transitionEvidence.sameUrlPath === 'boolean'
                ? context.transitionEvidence.sameUrlPath
                : null,
            signatureChanged:
              typeof context.transitionEvidence.signatureChanged === 'boolean'
                ? context.transitionEvidence.signatureChanged
                : null,
            status:
              typeof context.transitionEvidence.status === 'string'
                ? context.transitionEvidence.status
                : null,
            toObservationId:
              typeof context.transitionEvidence.toObservationId === 'string'
                ? context.transitionEvidence.toObservationId
                : null,
          }
        : null,
    pageMemoryBrief:
      context?.pageMemoryBrief && typeof context.pageMemoryBrief === 'object'
        ? context.pageMemoryBrief
        : null,
  };
}

function safeUrlPath(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

function parseJsonObject(text) {
  if (typeof text !== 'string') {
    throw new Error('local edge model returned a non-string response');
  }

  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start < 0 || end <= start) {
      throw new Error('local edge model response did not contain a JSON object');
    }
    return JSON.parse(trimmed.slice(start, end + 1));
  }
}

function sanitizeGraphCandidateValue(value) {
  if (typeof value === 'string') {
    return BLOCKED_GRAPH_TEXT.reduce(
      (text, blocked) => text.replaceAll(blocked, '[blocked-control]'),
      value,
    );
  }
  if (Array.isArray(value)) {
    return value
      .map((entry) => sanitizeGraphCandidateValue(entry))
      .filter((entry) => !(typeof entry === 'string' && entry.trim().length === 0));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, sanitizeGraphCandidateValue(entry)]),
    );
  }
  return value;
}

function readString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function firstNonEmpty(values) {
  return values.find((value) => typeof value === 'string' && value.trim().length > 0)?.trim();
}

function inferProvider(endpoint) {
  if (endpoint.includes('11434')) {
    return 'ollama';
  }
  if (endpoint.includes('/v1')) {
    return 'openai-compatible';
  }
  return 'unknown';
}

function normalizeEndpoint(endpoint) {
  const withProtocol = /^https?:\/\//.test(endpoint) ? endpoint : `http://${endpoint}`;
  return withProtocol.endsWith('/') ? withProtocol.slice(0, -1) : withProtocol;
}
