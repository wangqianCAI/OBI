import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

import {
  buildEdgeGraphDiscoveryPrompt,
  buildEdgeNavigationDiscoveryPrompt,
} from './local-edge-model.mjs';
import {
  buildRouteMapSelectionPortInput,
  selectionFromPath,
} from './page-graph-route-map-selection.mjs';

const DEFAULT_TIMEOUT_MS = 90_000;
const DEFAULT_OPENCLAW_CONFIG_PATH = path.join(homedir(), '.openclaw', 'openclaw.json');
const CLOUD_ROUTE_GRAPH_SYSTEM_PROMPT =
  'You are the cloud RouteGraph JSON builder for an ecommerce skill. Return exactly one strict JSON object matching the user-provided contract. Do not include markdown or prose.';

export async function discoverCloudModel(options = {}) {
  const config = await resolveCloudModelConfig(options);
  return toPublicCloudConfig(config);
}

export async function runCloudGraphDiscovery({
  configPath,
  env,
  existingNodeHints = [],
  fetchImpl = fetch,
  graphEvidence = null,
  observations,
  targetPath = null,
  timeoutMs,
}) {
  const config = await resolveCloudModelConfig({ configPath, env });
  const prompt = buildEdgeGraphDiscoveryPrompt(observations, {
    existingNodeHints,
    graphEvidence,
    targetPath,
  });
  if (!config.available) {
    return {
      available: false,
      candidate: null,
      model: config.model,
      prompt,
      provider: config.provider,
      warning: config.warning ?? 'cloud model is not configured or not reachable',
    };
  }

  let rawResponse = null;
  try {
    const response = await callOpenAICompatibleChat({
      config,
      fetchImpl,
      prompt,
      timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
    });
    rawResponse = response.text;

    return {
      available: true,
      candidate: parseJsonObject(rawResponse),
      model: config.model,
      prompt,
      provider: config.provider,
      rawResponse,
      rawResponseLength: rawResponse.length,
      systemPrompt: CLOUD_ROUTE_GRAPH_SYSTEM_PROMPT,
    };
  } catch (error) {
    return {
      available: false,
      candidate: null,
      model: config.model,
      prompt,
      provider: config.provider,
      rawResponse,
      rawResponseLength: rawResponse?.length ?? 0,
      systemPrompt: CLOUD_ROUTE_GRAPH_SYSTEM_PROMPT,
      warning: `cloud graph discovery failed: ${redactErrorMessage(error)}`,
    };
  }
}

export async function runCloudRepairCandidate({
  configPath,
  discovery,
  env,
  existingNodeHints = [],
  fetchImpl = fetch,
  navigationPolicy,
  observations,
  timeoutMs,
}) {
  const config = await resolveCloudModelConfig({ configPath, env });
  if (!config.available) {
    return {
      available: false,
      candidate: null,
      model: config.model,
      provider: config.provider,
      warning: config.warning ?? 'cloud model is not configured or not reachable',
    };
  }

  try {
    const response = await callOpenAICompatibleChat({
      config,
      fetchImpl,
      prompt: buildCloudRepairCandidatePrompt({
        discovery,
        existingNodeHints,
        navigationPolicy,
        observations,
      }),
      timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
    });

    return {
      available: true,
      candidate: parseJsonObject(response.text),
      model: config.model,
      provider: config.provider,
      rawResponseLength: response.text.length,
    };
  } catch (error) {
    return {
      available: false,
      candidate: null,
      model: config.model,
      provider: config.provider,
      warning: `cloud repair candidate failed: ${redactErrorMessage(error)}`,
    };
  }
}

export async function runCloudNavigationDiscovery({
  configPath,
  env,
  explorationProfile = 'focused',
  fetchImpl = fetch,
  navigationContext = null,
  observation,
  timeoutMs,
}) {
  const config = await resolveCloudModelConfig({ configPath, env });
  if (!config.available) {
    return {
      available: false,
      candidate: null,
      model: config.model,
      provider: config.provider,
      warning: config.warning ?? 'cloud model is not configured or not reachable',
    };
  }

  const prompt = buildEdgeNavigationDiscoveryPrompt(observation, {
    explorationProfile,
    navigationContext,
  });
  let rawResponse = null;
  try {
    const response = await callOpenAICompatibleChat({
      config,
      fetchImpl,
      prompt,
      timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
    });
    rawResponse = response.text;
    const candidate = parseJsonObject(rawResponse);
    if (!hasNavigationDiscoveryCandidate(candidate)) {
      const retryPrompt = buildEmptyNavigationRetryPrompt({ prompt, rawResponse });
      const retryResponse = await callOpenAICompatibleChat({
        config,
        fetchImpl,
        prompt: retryPrompt,
        timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
      });
      rawResponse = retryResponse.text;

      return {
        available: true,
        candidate: parseJsonObject(rawResponse),
        model: config.model,
        prompt: retryPrompt,
        provider: config.provider,
        rawResponse,
        rawResponseLength: rawResponse.length,
        retryCount: 1,
        warning: 'cloud navigation discovery returned no candidates; retried once',
      };
    }

    return {
      available: true,
      candidate,
      model: config.model,
      prompt,
      provider: config.provider,
      rawResponse,
      rawResponseLength: rawResponse.length,
      retryCount: 0,
    };
  } catch (error) {
    return {
      available: false,
      candidate: null,
      model: config.model,
      prompt,
      provider: config.provider,
      rawResponse,
      rawResponseLength: rawResponse?.length ?? 0,
      warning: `cloud navigation discovery failed: ${redactErrorMessage(error)}`,
    };
  }
}

export async function runCloudRouteMapSelection({
  configPath,
  currentNodeId,
  env,
  fetchImpl = fetch,
  graph,
  routeMap,
  task,
  timeoutMs,
}) {
  const config = await resolveCloudModelConfig({ configPath, env });
  const portInput = buildRouteMapSelectionPortInput({
    currentNodeId,
    graph,
    routeMap,
    task,
  });
  const prompt = buildCloudRouteMapSelectionPrompt(portInput);
  if (!config.available) {
    return {
      available: false,
      candidatePaths: portInput.candidatePaths,
      model: config.model,
      prompt,
      provider: config.provider,
      selection: portInput.candidatePaths[0] ? selectionFromPath(portInput.candidatePaths[0]) : null,
      warning: config.warning ?? 'cloud model is not configured or not reachable',
    };
  }

  let rawResponse = null;
  try {
    const response = await callOpenAICompatibleChat({
      config,
      fetchImpl,
      prompt,
      timeoutMs: timeoutMs ?? DEFAULT_TIMEOUT_MS,
    });
    rawResponse = response.text;
    const candidate = parseJsonObject(rawResponse);
    const selection = normalizeCloudRouteMapSelection({
      candidate,
      candidatePaths: portInput.candidatePaths,
    });
    return {
      available: true,
      candidatePaths: portInput.candidatePaths,
      model: config.model,
      prompt,
      provider: config.provider,
      rawResponse,
      rawResponseLength: rawResponse.length,
      selection,
    };
  } catch (error) {
    return {
      available: false,
      candidatePaths: portInput.candidatePaths,
      model: config.model,
      prompt,
      provider: config.provider,
      rawResponse,
      rawResponseLength: rawResponse?.length ?? 0,
      selection: portInput.candidatePaths[0] ? selectionFromPath(portInput.candidatePaths[0]) : null,
      warning: `cloud route-map selection failed: ${redactErrorMessage(error)}`,
    };
  }
}

function buildCloudRouteMapSelectionPrompt(portInput) {
  return [
    'You are a RouteMap path selector for an ecommerce browser agent.',
    'Return only strict JSON. Do not include markdown.',
    'The live BrowserOS snapshot remains authoritative. Select from candidatePaths only.',
    'Do not invent pages, routes, fields, facts, or task completion criteria.',
    'Prefer the smallest path that covers the user task target and necessary confirmation boundaries.',
    '',
    'Required JSON shape:',
    '{',
    '  "selectedPathId": "path id from candidatePaths or null",',
    '  "selectedNodeIds": ["node id from selected path"],',
    '  "selectedEdgeIds": ["edge id from selected path"],',
    '  "selectedStateTransitionIds": ["state transition id from selected path"],',
    '  "intent": "short intent hint or null",',
    '  "reasons": {"nodeOrEdgeOrTransitionId": "short reason"},',
    '  "warnings": ["string"]',
    '}',
    '',
    'Selection port input:',
    JSON.stringify(portInput),
  ].join('\n');
}

function normalizeCloudRouteMapSelection({ candidate, candidatePaths }) {
  const pathById = new Map(candidatePaths.map((path) => [path.pathId, path]));
  const selectedPath =
    typeof candidate?.selectedPathId === 'string' ? pathById.get(candidate.selectedPathId) : null;
  if (selectedPath) {
    const pathSelection = selectionFromPath(selectedPath);
    return {
      ...pathSelection,
      reasons: {
        ...pathSelection.reasons,
        ...(candidate.reasons ?? {}),
      },
      warnings: [...(pathSelection.warnings ?? []), ...(candidate.warnings ?? [])],
    };
  }
  return {
    intent: typeof candidate?.intent === 'string' ? candidate.intent : null,
    reasons: candidate?.reasons && typeof candidate.reasons === 'object' ? candidate.reasons : {},
    selectedEdgeIds: Array.isArray(candidate?.selectedEdgeIds) ? candidate.selectedEdgeIds : [],
    selectedNodeIds: Array.isArray(candidate?.selectedNodeIds) ? candidate.selectedNodeIds : [],
    selectedStateTransitionIds: Array.isArray(candidate?.selectedStateTransitionIds)
      ? candidate.selectedStateTransitionIds
      : [],
    warnings: Array.isArray(candidate?.warnings) ? candidate.warnings : [],
  };
}

function buildEmptyNavigationRetryPrompt({ prompt, rawResponse }) {
  return [
    prompt,
    '',
    'Retry instruction:',
    'Your previous JSON contained no usable navigation candidates.',
    'Re-read the Visible clickable candidates above and return candidates discovered by the model only. The local crawler has no rule fallback in model-guided mode.',
    'Do not use an empty array to mean "do not click". If a visible entry is useful graph evidence but should not be clicked now, output it as shadow with candidateClass and expectedOutcome.',
    'Include shell_route sidebar/header route entries, main_route body links/forms/details, state_control tabs/categories/filters/sort/pagination/menu expansions, and record_boundary write/export/payment/final-submit controls when visible. Treat modal_control drawers/dialogs/overlays as cleanup-only evidence, not traversal targets.',
    'For large homogeneous sibling groups such as product categories, filters, sort choices, pagination, cards, table rows, or repeated details, include useful entries and give siblings the same interactionCluster key/type so the local crawler can sample representative options instead of spending the whole budget on every sibling.',
    'Use auto_explore for safe route/state candidates worth probing; use shadow for repeated shell navigation, low-value/dead-end content, current-page highlights, and useful-but-not-prioritized entries; use record_only for dangerous boundaries; use shadow or record_only for modal_control and overlay cleanup entries.',
    'Keep strict JSON with the same required shape.',
    '',
    `Previous empty response: ${String(rawResponse ?? '').slice(0, 1200)}`,
  ].join('\n');
}

function hasNavigationDiscoveryCandidate(candidate) {
  return [
    candidate?.candidates,
    candidate?.navigationCandidates,
    candidate?.auto,
    candidate?.autoExplore,
    candidate?.recordOnly,
    candidate?.record_only,
    candidate?.shadow,
    candidate?.ignore,
    candidate?.selectedElementIds,
  ].some((value) => Array.isArray(value) && value.length > 0);
}

export function buildCloudRepairCandidatePrompt({
  discovery,
  existingNodeHints = [],
  navigationPolicy,
  observations,
}) {
  const capabilityRun = discovery.capabilityRun ?? discovery;
  const reviewFindings = capabilityRun.quality?.reviewFindings ?? [];
  const brainCandidate = capabilityRun.brainCandidate?.modelCandidate ?? {};
  const ruleNotAnswerable = capabilityRun.ruleBaseline?.notAnswerablePages ?? [];
  const ruleUnmatchedPages = capabilityRun.ruleBaseline?.unmatchedPages ?? [];
  const targetObservationIds = new Set(
    [...ruleNotAnswerable, ...ruleUnmatchedPages]
      .map((page) => page.observationId)
      .filter((observationId) => typeof observationId === 'string' && observationId.length > 0),
  );
  const relevantObservations =
    targetObservationIds.size > 0
      ? observations.filter((observation) => targetObservationIds.has(observation.observationId))
      : observations.slice(0, 8);
  const compactObservations = relevantObservations.map((observation) => ({
    landmarks: compactRepairLandmarks(observation, navigationPolicy),
    observationId: observation.observationId,
    page: {
      pageKey: observation.page?.pageKey,
      title: observation.page?.title,
      url: observation.page?.url,
    },
    pageSpecificLandmarks: compactPageSpecificLandmarks(observation, navigationPolicy),
    pageSpecificSnippets: compactPageSpecificSnippets(observation, navigationPolicy),
    snapshotText: compactSnapshotText(observation.snapshot?.text ?? ''),
  }));

  return [
    'You are the cloud repair candidate brain for an ecommerce PageGraph skill.',
    'Return only strict JSON. Do not include markdown.',
    'The repair candidate is review-only. It must never directly edit skill files.',
    'Use only sanitized observations and the provided observation IDs.',
    'Do not propose write actions, account actions, exports, refunds, publishing, or bulk operations.',
    'Prefer collect_more_evidence when an unknown page has mostly shared navigation and weak source landmarks.',
    'Only propose add_page_node when title, URL path, and page-specific landmarks support a stable read-only page.',
    'If proposing a new node, set reviewRequired=true and include validation steps.',
    'If the safer answer is to keep the page not-answerable, say mark_not_answerable.',
    'When possible, reuse existing node IDs instead of inventing near-duplicates.',
    '',
    'Required JSON shape:',
    '{',
    '  "repairs": [',
    '    {',
    '      "repairId": "string",',
    '      "action": "add_page_node|extend_existing_node|mark_not_answerable|collect_more_evidence",',
    '      "confidence": 0.0,',
    '      "risk": "read_only|review_required",',
    '      "reviewRequired": true,',
    '      "observationIds": ["string"],',
    '      "findingCodes": ["string"],',
    '      "proposedNode": {',
    '        "nodeIdHint": "platform.domain.page",',
    '        "pageKeyHint": "string",',
    '        "businessDomain": "product|order|logistics_package|after_sale|analytics|review|promotion|settlement|shop_overview|unknown",',
    '        "urlPatterns": ["string"],',
    '        "titleHints": ["string"],',
    '        "landmarkGroups": [["string"]]',
    '      },',
    '      "reason": "short reason",',
    '      "validation": ["schema/replay/promotion checks to run"],',
    '      "blockedBy": ["missing evidence or risk reason"]',
    '    }',
    '  ],',
    '  "warnings": ["string"]',
    '}',
    '',
    'Existing node hints:',
    existingNodeHints.length > 0 ? JSON.stringify(existingNodeHints) : 'none',
    '',
    'Review findings:',
    JSON.stringify(reviewFindings),
    '',
    'Rule not-answerable pages:',
    JSON.stringify(ruleNotAnswerable),
    '',
    'Rule unmatched normal pages:',
    JSON.stringify(ruleUnmatchedPages),
    '',
    'Observation selection:',
    JSON.stringify({
      includedObservationCount: compactObservations.length,
      targetObservationIds: [...targetObservationIds],
      totalObservationCount: observations.length,
    }),
    '',
    'Cloud discovery candidate:',
    JSON.stringify(brainCandidate),
    '',
    'Sanitized observations:',
    JSON.stringify(compactObservations),
  ].join('\n');
}

function compactSnapshotText(text) {
  return String(text).replace(/\s+/g, ' ').trim().slice(0, 800);
}

function compactRepairLandmarks(observation, navigationPolicy) {
  const pageSpecific = compactPageSpecificLandmarks(observation, navigationPolicy);
  const output = [...pageSpecific];
  const seen = new Set(pageSpecific.map((entry) => entry.split(':').slice(1).join(':')));
  for (const landmark of observation.landmarks ?? []) {
    const text = readString(landmark.text);
    if (!text || seen.has(text) || isSharedNavigationText(text, navigationPolicy)) {
      continue;
    }
    output.push(`${landmark.kind ?? 'other'}:${text}`);
    seen.add(text);
    if (output.length >= 24) {
      break;
    }
  }
  return output;
}

function compactPageSpecificLandmarks(observation, navigationPolicy) {
  const keywords = derivePageKeywords(observation, navigationPolicy);
  const output = [];
  const seen = new Set();
  const landmarks = observation.landmarks ?? [];
  for (const landmark of landmarks) {
    const text = readString(landmark.text);
    if (!text || seen.has(text) || isSharedNavigationText(text, navigationPolicy)) {
      continue;
    }
    if (keywords.length > 0 && !keywords.some((keyword) => text.includes(keyword))) {
      continue;
    }
    seen.add(text);
    output.push(`${landmark.kind ?? 'other'}:${text}`);
    if (output.length >= 16) {
      break;
    }
  }
  const supplementalStart = Math.floor(landmarks.length * 0.35);
  for (const landmark of landmarks.slice(supplementalStart)) {
    const text = readString(landmark.text);
    if (!text || seen.has(text) || isSharedNavigationText(text, navigationPolicy)) {
      continue;
    }
    if (!isLikelyPageContentLandmark(landmark)) {
      continue;
    }
    seen.add(text);
    output.push(`${landmark.kind ?? 'other'}:${text}`);
    if (output.length >= 16) {
      break;
    }
  }
  return output;
}

function isLikelyPageContentLandmark(landmark) {
  const text = readString(landmark.text);
  if (!text) {
    return false;
  }
  if (['column', 'heading', 'tab', 'textbox'].includes(landmark.kind)) {
    return true;
  }
  return /数据|数量|金额|状态|搜索|筛选|待处理|评价|访客|浏览|转化|今日|昨日|近\d+日/u.test(text);
}

function compactPageSpecificSnippets(observation, navigationPolicy) {
  const text = normalizeWhitespace(observation.snapshot?.text ?? '');
  if (!text) {
    return [];
  }
  const keywords = derivePageKeywords(observation, navigationPolicy);
  const snippets = [];
  const seen = new Set();
  for (const keyword of keywords) {
    let index = text.indexOf(keyword);
    while (index >= 0 && snippets.length < 8) {
      const start = Math.max(0, index - 120);
      const end = Math.min(text.length, index + keyword.length + 220);
      const snippet = text.slice(start, end).trim();
      const key = snippet.slice(0, 120);
      if (!seen.has(key)) {
        seen.add(key);
        snippets.push(snippet);
      }
      index = text.indexOf(keyword, index + keyword.length);
    }
    if (snippets.length >= 8) {
      break;
    }
  }
  return snippets;
}

function derivePageKeywords(observation, navigationPolicy) {
  const values = [
    observation.page?.title,
    ...safeUrlPathTokens(observation.page?.url),
    ...(observation.landmarks ?? []).map((landmark) => landmark.text),
  ];
  const seen = new Set();
  const output = [];
  for (const value of values) {
    for (const token of splitKeywordValue(value)) {
      if (seen.has(token) || isSharedNavigationText(token, navigationPolicy)) {
        continue;
      }
      seen.add(token);
      output.push(token);
      if (output.length >= 12) {
        return output;
      }
    }
  }
  return output;
}

function splitKeywordValue(value) {
  const text = readString(value);
  if (!text) {
    return [];
  }
  const tokens = text
    .replace(/^https?:\/\/[^/]+/i, '')
    .split(/[^0-9A-Za-z\u4e00-\u9fff]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && token.length <= 24);
  return tokens.length > 0 ? tokens : [text].filter((token) => token.length <= 24);
}

function safeUrlPathTokens(url) {
  try {
    return new URL(url).pathname.split('/');
  } catch {
    return [];
  }
}

function normalizeWhitespace(value) {
  return String(value).replace(/\s+/g, ' ').trim();
}

function isSharedNavigationText(text, navigationPolicy) {
  const sharedText = Array.isArray(navigationPolicy?.sharedNavigationText)
    ? navigationPolicy.sharedNavigationText
    : [];
  return sharedText.includes(text);
}

async function resolveCloudModelConfig(options = {}) {
  const env = options.env ?? process.env;
  if (isTruthy(env.PAGE_GRAPH_CLOUD_MODEL_DISABLED) || env.PAGE_GRAPH_CLOUD_MODEL === 'off') {
    return {
      available: false,
      model: null,
      provider: null,
      source: 'disabled',
      warning: 'cloud model disabled by environment',
    };
  }

  const explicitEndpoint = firstNonEmpty([
    env.PAGE_GRAPH_CLOUD_MODEL_ENDPOINT,
    env.CLOUD_MODEL_ENDPOINT,
    env.OPENAI_BASE_URL,
  ]);
  const explicitApiKey = firstNonEmpty([
    env.PAGE_GRAPH_CLOUD_MODEL_API_KEY,
    env.CLOUD_MODEL_API_KEY,
    env.OPENAI_API_KEY,
  ]);
  const explicitModel = firstNonEmpty([
    env.PAGE_GRAPH_CLOUD_MODEL,
    env.CLOUD_MODEL,
    env.OPENAI_MODEL,
  ]);
  const explicitProvider = firstNonEmpty([
    env.PAGE_GRAPH_CLOUD_MODEL_PROVIDER,
    env.CLOUD_MODEL_PROVIDER,
  ]);

  if (explicitEndpoint || explicitApiKey || explicitModel) {
    const modelRef = parseModelRef(explicitModel, explicitProvider);
    return finalizeCloudConfig({
      api: 'openai-compatible',
      apiKey: explicitApiKey,
      configPath: null,
      endpoint: explicitEndpoint,
      model: modelRef.model,
      provider: modelRef.provider,
      source: 'env',
    });
  }

  const configPath = path.resolve(
    options.configPath ??
      env.PAGE_GRAPH_CLOUD_MODEL_CONFIG ??
      env.OPENCLAW_CONFIG_PATH ??
      env.OPENCLAW_CONFIG ??
      DEFAULT_OPENCLAW_CONFIG_PATH,
  );

  let config;
  try {
    config = JSON.parse(await readFile(configPath, 'utf8'));
  } catch {
    return {
      available: false,
      configPath,
      model: null,
      provider: null,
      source: 'openclaw-config',
      warning: 'OpenClaw config was not found or is not valid JSON',
    };
  }

  const primaryModel = readPrimaryModel(config);
  const primaryRef = parseModelRef(primaryModel, explicitProvider);
  const providerId = primaryRef.provider ?? firstProviderId(config);
  const providerConfig =
    providerId === undefined ? undefined : config.models?.providers?.[providerId];
  const providerModel = readProviderModel(providerConfig, primaryRef.model);

  return finalizeCloudConfig({
    api: readString(providerConfig?.api) ?? 'openai-compatible',
    apiKey: readString(providerConfig?.apiKey ?? providerConfig?.api_key ?? providerConfig?.key),
    configPath,
    endpoint: readString(
      providerConfig?.baseUrl ?? providerConfig?.baseURL ?? providerConfig?.endpoint,
    ),
    model: providerModel,
    provider: providerId,
    source: 'openclaw-config',
  });
}

function finalizeCloudConfig(config) {
  if (!config.endpoint) {
    return {
      ...withoutSecret(config),
      available: false,
      warning: 'cloud model endpoint is missing',
    };
  }
  if (!config.model) {
    return {
      ...withoutSecret(config),
      available: false,
      warning: 'cloud model id is missing',
    };
  }
  if (!config.apiKey) {
    return {
      ...withoutSecret(config),
      available: false,
      warning: 'cloud model API key is missing',
    };
  }
  if (!isOpenAICompatibleApi(config.api)) {
    return {
      ...withoutSecret(config),
      available: false,
      warning: `unsupported cloud model API: ${config.api}`,
    };
  }

  return {
    ...config,
    available: true,
    endpoint: normalizeEndpoint(config.endpoint),
  };
}

function withoutSecret(config) {
  const { apiKey: _apiKey, ...publicConfig } = config;
  return publicConfig;
}

function toPublicCloudConfig(config) {
  return {
    api: config.api ?? null,
    available: config.available === true,
    configPath: config.configPath ?? null,
    endpoint: config.endpoint ?? null,
    model: config.model ?? null,
    provider: config.provider ?? null,
    source: config.source ?? null,
    warning: config.warning,
  };
}

async function callOpenAICompatibleChat({ config, fetchImpl, prompt, timeoutMs }) {
  const response = await fetchWithTimeout(`${config.endpoint}/chat/completions`, {
    body: JSON.stringify({
      messages: [
        {
          content: CLOUD_ROUTE_GRAPH_SYSTEM_PROMPT,
          role: 'system',
        },
        {
          content: prompt,
          role: 'user',
        },
      ],
      model: config.model,
      stream: false,
    }),
    fetchImpl,
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      'content-type': 'application/json',
    },
    method: 'POST',
    timeoutMs,
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${await safeResponseText(response)}`);
  }

  const payload = await response.json();
  const text =
    payload?.choices?.[0]?.message?.content ??
    payload?.choices?.[0]?.text ??
    payload?.output_text ??
    payload?.content;
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('cloud model response did not contain text content');
  }
  return { text };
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

async function safeResponseText(response) {
  try {
    return (await response.text()).slice(0, 500);
  } catch {
    return '<unreadable response>';
  }
}

function parseJsonObject(text) {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start < 0 || end <= start) {
      throw new Error('cloud model response did not contain a JSON object');
    }
    return JSON.parse(trimmed.slice(start, end + 1));
  }
}

function readPrimaryModel(config) {
  return firstNonEmpty([
    config?.agents?.defaults?.model?.primary,
    config?.agents?.defaults?.model,
    config?.models?.primary,
  ]);
}

function readProviderModel(providerConfig, preferredModel) {
  if (preferredModel) {
    return preferredModel;
  }
  const firstModel = Array.isArray(providerConfig?.models) ? providerConfig.models[0] : undefined;
  if (typeof firstModel === 'string') {
    return firstModel;
  }
  return readString(firstModel?.id ?? firstModel?.name ?? providerConfig?.model);
}

function firstProviderId(config) {
  return Object.keys(config?.models?.providers ?? {}).find(Boolean);
}

function parseModelRef(modelRef, explicitProvider) {
  const text = readString(modelRef);
  if (!text) {
    return {
      model: null,
      provider: readString(explicitProvider) ?? null,
    };
  }
  const slashIndex = text.indexOf('/');
  if (slashIndex > 0 && slashIndex < text.length - 1) {
    return {
      model: text.slice(slashIndex + 1),
      provider: text.slice(0, slashIndex),
    };
  }
  return {
    model: text,
    provider: readString(explicitProvider) ?? null,
  };
}

function isOpenAICompatibleApi(api) {
  return api === undefined || /openai|compatible|chat|completion/i.test(api);
}

function readString(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function firstNonEmpty(values) {
  return values.find((value) => typeof value === 'string' && value.trim().length > 0)?.trim();
}

function normalizeEndpoint(endpoint) {
  const withProtocol = /^https?:\/\//.test(endpoint) ? endpoint : `http://${endpoint}`;
  const trimmed = withProtocol.endsWith('/') ? withProtocol.slice(0, -1) : withProtocol;
  return trimmed.endsWith('/chat/completions')
    ? trimmed.slice(0, -'/chat/completions'.length)
    : trimmed;
}

function isTruthy(value) {
  return /^(1|true|yes)$/i.test(String(value ?? ''));
}

function redactErrorMessage(error) {
  return String(error instanceof Error ? error.message : error)
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer <redacted>')
    .replace(/("api(?:_|-)?key"\s*:\s*")[^"]+"/gi, '$1<redacted>"')
    .slice(0, 700);
}
