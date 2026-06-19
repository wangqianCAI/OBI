import { createNodeDryRun } from './page-graph-runtime.mjs';

export const DEFAULT_ROUTE_MAP_TOKEN_LIMIT = 2000;
export const DEFAULT_ASSISTIVE_CONTEXT_TOKEN_LIMIT = 2000;
export const DEFAULT_RELEVANT_PAGE_LIMIT = 5;

const DOMAIN_KEYWORDS = {
  after_sale: ['after sale', 'aftersale', 'refund', 'return', '售后', '退款', '退货'],
  analytics: ['analytics', 'data', 'metric', 'trend', '数据', '指标', '趋势'],
  logistics_package: [
    'logistics',
    'package',
    'delivery',
    'shipping',
    '物流',
    '包裹',
    '发货',
    '运单',
  ],
  order: ['order', 'payment', 'buyer', '订单', '付款', '待发货', '售后状态'],
  product: ['product', 'sku', 'stock', 'price', '商品', '库存', '价格', '草稿'],
  promotion: ['promotion', 'campaign', 'marketing', '营销', '活动', '推广'],
  review: ['review', 'rating', '评价', '评分'],
  settlement: ['settlement', 'finance', 'balance', '资金', '结算', '余额', '提现'],
  shop_overview: ['overview', 'dashboard', 'home', '概览', '首页', '店铺'],
};

const LEAK_PATTERNS = [
  { label: 'cookie', pattern: /\bcookie\s*[:=]/i },
  { label: 'token', pattern: /\b(token|authorization|bearer)\s*[:=]/i },
  { label: 'phone', pattern: /\b1[3-9]\d{9}\b/ },
  { label: 'order_id', pattern: /\b(?:ORD-\d+|\d{18,})\b/ },
  { label: 'tracking_number', pattern: /\b[A-Z]{2}\d{8,}\b/ },
];

export function buildRouteMap({
  generatedAt = new Date().toISOString(),
  graph,
  graphPath,
  modelSelection,
  mode = 'unknown',
  observation,
  skill,
  task,
  intent,
  tokenLimits = {},
}) {
  const effectiveIntent = normalizeSelectionIntent(modelSelection) ?? intent;
  const maxRouteMapTokens = tokenLimits.routeMap ?? DEFAULT_ROUTE_MAP_TOKEN_LIMIT;
  const maxAssistiveContextTokens =
    tokenLimits.assistiveContext ?? DEFAULT_ASSISTIVE_CONTEXT_TOKEN_LIMIT;
  const pageLimit = tokenLimits.relevantPages ?? DEFAULT_RELEVANT_PAGE_LIMIT;
  const dryRun = createNodeDryRun({ graph, observation });
  const selectedNodes = selectRelevantNodes({
    dryRun,
    graph,
    limit: pageLimit,
    modelSelection,
    task,
    intent: effectiveIntent,
  });
  const selectedNodeIds = new Set(selectedNodes.map((node) => node.nodeId));
  const currentNodeId = dryRun.matchedNode.nodeId ?? dryRun.readiness.routeNodeId;
  const relevantPages = selectedNodes.map((node) =>
    buildRelevantPage({
      dryRun,
      graph,
      intent: effectiveIntent,
      node,
      task,
    }),
  );
  const routeCandidates = buildRouteCandidates({
    currentNodeId,
    graph,
    modelSelection,
    requestedIntent: effectiveIntent,
    navigationPolicy: skill?.navigationPolicy,
    selectedNodeIds,
  });
  const stateTransitions = buildStateTransitions({
    currentNodeId,
    graph,
    modelSelection,
    routeCandidates,
    selectedNodeIds,
  });
  const actionHints = buildActionHints({ graph, selectedNodeIds });
  const knownMissingEvidence = buildMissingEvidence({ dryRun, graph, selectedNodes });
  const warnings = [...(dryRun.warnings ?? [])];
  const selectionWarnings = normalizeModelSelection({
    currentNodeId,
    graph,
    modelSelection,
  }).warnings;
  warnings.push(...selectionWarnings);

  if (
    observation.redaction?.status !== 'applied' &&
    observation.redaction?.status !== 'not_needed'
  ) {
    warnings.push('observation redaction is not applied; RouteMap contains only graph metadata');
  }
  if (dryRun.readiness.readinessFailure?.code) {
    warnings.push(`current page readiness failure: ${dryRun.readiness.readinessFailure.code}`);
  }

  const routeMap = {
    schemaVersion: 1,
    mode,
    generatedAt,
    skillId: skill?.manifest?.skillId ?? 'unknown',
    platform: skill?.manifest?.platform ?? observation.platform ?? graph.platform,
    observationId: observation.observationId,
    snapshotAuthority: {
      authoritative: true,
      rule: 'snapshot_over_route_map',
    },
    currentPage: {
      pageKey: observation.page?.pageKey ?? null,
      title: observation.page?.title ?? '',
      urlPath: getUrlPath(observation.page?.url),
      matchedNodeId: dryRun.matchedNode.nodeId,
      routeNodeId: dryRun.readiness.routeNodeId,
      businessDomain: findGraphNode(graph, dryRun.matchedNode.nodeId)?.businessDomain ?? null,
      routeReached: dryRun.readiness.routeReached,
      sourceReady: dryRun.readiness.sourceReady,
      graphVerified: dryRun.readiness.graphVerified,
    },
    taskHint: {
      text: task ?? null,
      intent: effectiveIntent ?? inferIntent(task) ?? null,
    },
    relevantPages,
    routeCandidates,
    stateTransitions,
    safeNavigationHints: actionHints.safeNavigationHints,
    confirmRequiredHints: actionHints.confirmRequiredHints,
    blockedHints: actionHints.blockedHints,
    recoveryGuards: buildRecoveryGuards({ dryRun }),
    cacheHints: buildCacheHints({ graph, selectedNodes }),
    knownMissingEvidence,
    confidence: buildConfidence({ dryRun, relevantPages, task }),
    tokenBudget: {
      routeMapTokens: 0,
      maxRouteMapTokens,
      assistiveContextTokens: 0,
      maxAssistiveContextTokens,
      overBudget: false,
      trimmed: [],
    },
    redaction: removeUndefined({
      status: observation.redaction?.status ?? 'not_applied',
      policyId: observation.redaction?.policyId,
      maskedKinds: observation.redaction?.maskedKinds ?? [],
      rawTextIncluded: false,
      leakCheck: 'pass',
    }),
    warnings,
  };

  routeMap.redaction.leakCheck =
    findRedactionLeaks(routeMap).length === 0 ? 'pass' : 'review_required';
  if (routeMap.redaction.leakCheck !== 'pass') {
    routeMap.warnings.push('RouteMap leak check requires review');
  }

  applyTokenBudget(routeMap);
  return {
    dryRun,
    graphPath: graphPath ?? null,
    routeMap,
  };
}

export function buildRouteMapPlanningBrief(routeMap) {
  const routes = (routeMap.routeCandidates ?? []).map((route) => buildPlanningRoute(route));
  return removeUndefined({
    currentPage: removeUndefined({
      businessDomain: routeMap.currentPage?.businessDomain,
      matchedNodeId: routeMap.currentPage?.matchedNodeId,
      sourceReady: routeMap.currentPage?.sourceReady,
      title: routeMap.currentPage?.title,
      urlPath: routeMap.currentPage?.urlPath,
    }),
    snapshotAuthority: routeMap.snapshotAuthority?.rule,
    taskHint: removeUndefined(routeMap.taskHint ?? {}),
    relevantPages: (routeMap.relevantPages ?? []).map((page) =>
      removeUndefined({
        nodeId: page.nodeId,
        domain: page.businessDomain,
        risk: page.risk,
        sources: page.sources.map((source) =>
          removeUndefined({
            id: source.sourceId,
            object: source.object,
            provides: source.provides,
          }),
        ),
        interactionPatterns: buildPlanningInteractionPatterns(page.interactionPatterns),
      }),
    ),
    routes,
    stateTransitions: buildPlanningStateTransitions(routeMap.stateTransitions),
    guards: (routeMap.recoveryGuards ?? []).map((guard) =>
      removeUndefined({
        guard: guard.guard,
        hint: guard.hint,
        severity: guard.severity,
      }),
    ),
    missingEvidence: routeMap.knownMissingEvidence ?? [],
    confidence: routeMap.confidence,
    redaction: removeUndefined({
      leakCheck: routeMap.redaction?.leakCheck,
      rawTextIncluded: false,
      status: routeMap.redaction?.status,
    }),
  });
}

function buildPlanningRoute(route) {
  return removeUndefined({
    action: route.action,
    confirm: route.requiresConfirmation,
    from: route.from,
    locatorHints: route.locatorHints,
    risk: route.risk,
    targetHint: route.targetHint,
    to: route.to,
    waitFor: route.waitFor,
  });
}

function buildPlanningInteractionPatterns(patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) {
    return undefined;
  }
  return patterns.map((pattern) =>
    removeUndefined({
      id: pattern.patternId,
      type: pattern.type,
      purpose: pattern.purpose,
      scope: pattern.scope,
      stateChange: pattern.stateChange,
      strategyHints: pattern.strategyHints,
      progressEvidence: pattern.progressEvidence,
      targetStateEvidence: pattern.targetStateEvidence,
      boundaryAction: pattern.boundaryAction,
    }),
  );
}

function buildPlanningStateTransitions(transitions) {
  if (!Array.isArray(transitions) || transitions.length === 0) {
    return undefined;
  }
  return transitions.map((transition) =>
    removeUndefined({
      id: transition.transitionId,
      nodeId: transition.nodeId,
      trigger: transition.trigger,
      type: transition.type,
      targetState: transition.targetState,
      locatorHints: transition.locatorHints,
      progressEvidence: transition.progressEvidence,
      targetStateEvidence: transition.targetStateEvidence,
      risk: transition.risk,
      confirm: transition.requiresConfirmation,
      waitFor: transition.waitFor,
    }),
  );
}

function normalizeModelSelection({ currentNodeId, graph, modelSelection }) {
  const graphNodeIds = new Set((graph.nodes ?? []).map((node) => node.nodeId));
  const graphEdgeIds = new Set((graph.edges ?? []).map((edge) => edge.edgeId));
  const graphStateTransitionIds = new Set(
    (graph.stateTransitions ?? []).map((transition) => transition.transitionId),
  );
  const explicitNodeIds = new Set();
  const edgeEndpointNodeIds = new Set();
  const selectedNodeIds = new Set();
  const selectedEdgeIds = new Set();
  const selectedStateTransitionIds = new Set();
  const reasons = new Map();
  const warnings = [];

  if (!modelSelection || typeof modelSelection !== 'object') {
    return {
      reasons,
      edgeEndpointNodeIds,
      explicitNodeIds,
      selectedEdgeIds,
      selectedStateTransitionIds,
      selectedNodeIds,
      warnings,
    };
  }

  if (typeof currentNodeId === 'string' && graphNodeIds.has(currentNodeId)) {
    selectedNodeIds.add(currentNodeId);
    explicitNodeIds.add(currentNodeId);
  }

  for (const nodeId of modelSelection.selectedNodeIds ?? []) {
    if (typeof nodeId !== 'string' || !graphNodeIds.has(nodeId)) {
      warnings.push(`local edge model selected unknown node: ${String(nodeId)}`);
      continue;
    }
    selectedNodeIds.add(nodeId);
    explicitNodeIds.add(nodeId);
  }

  for (const edgeId of modelSelection.selectedEdgeIds ?? []) {
    if (typeof edgeId !== 'string' || !graphEdgeIds.has(edgeId)) {
      warnings.push(`local edge model selected unknown edge: ${String(edgeId)}`);
      continue;
    }
    selectedEdgeIds.add(edgeId);
    const edge = (graph.edges ?? []).find((candidate) => candidate.edgeId === edgeId);
    if (edge) {
      selectedNodeIds.add(edge.from);
      selectedNodeIds.add(edge.to);
      edgeEndpointNodeIds.add(edge.from);
      edgeEndpointNodeIds.add(edge.to);
    }
  }

  for (const transitionId of modelSelection.selectedStateTransitionIds ?? []) {
    if (typeof transitionId !== 'string' || !graphStateTransitionIds.has(transitionId)) {
      warnings.push(`local edge model selected unknown state transition: ${String(transitionId)}`);
      continue;
    }
    selectedStateTransitionIds.add(transitionId);
    const transition = (graph.stateTransitions ?? []).find(
      (candidate) => candidate.transitionId === transitionId,
    );
    if (transition?.nodeId) {
      selectedNodeIds.add(transition.nodeId);
      explicitNodeIds.add(transition.nodeId);
    }
  }

  if (modelSelection.reasons && typeof modelSelection.reasons === 'object') {
    for (const [id, reason] of Object.entries(modelSelection.reasons)) {
      if (typeof reason === 'string' && reason.trim().length > 0) {
        reasons.set(id, reason.trim().slice(0, 160));
      }
    }
  }

  for (const warning of modelSelection.warnings ?? []) {
    if (typeof warning === 'string' && warning.trim().length > 0) {
      warnings.push(`local edge model warning: ${warning.trim().slice(0, 160)}`);
    }
  }

  return {
    reasons,
    edgeEndpointNodeIds,
    explicitNodeIds,
    selectedEdgeIds,
    selectedStateTransitionIds,
    selectedNodeIds,
    warnings,
  };
}

function normalizeSelectionIntent(modelSelection) {
  if (!modelSelection || typeof modelSelection !== 'object') {
    return null;
  }
  const intent = modelSelection.intent;
  return typeof intent === 'string' && intent.trim().length > 0
    ? intent.trim().slice(0, 120)
    : null;
}

function selectRelevantNodes({ dryRun, graph, limit, modelSelection, task, intent }) {
  const scores = new Map();
  const reasons = new Map();
  const currentNodeId = dryRun.matchedNode.nodeId ?? dryRun.readiness.routeNodeId;
  if (typeof currentNodeId !== 'string' || currentNodeId.length === 0) {
    return [];
  }
  const taskText = normalize(`${task ?? ''} ${intent ?? ''}`);
  const normalizedSelection = normalizeModelSelection({
    currentNodeId,
    graph,
    modelSelection,
  });

  if (normalizedSelection.explicitNodeIds.size > 0) {
    return [...(graph.nodes ?? [])]
      .filter((node) => normalizedSelection.selectedNodeIds.has(node.nodeId))
      .sort(
        (left, right) =>
          selectionOrder(normalizedSelection.selectedNodeIds, left.nodeId) -
          selectionOrder(normalizedSelection.selectedNodeIds, right.nodeId),
      )
      .slice(0, Math.max(1, limit))
      .map((node) => ({
        ...node,
        routeMapReasons: buildSelectedNodeReasons({
          currentNodeId,
          nodeId: node.nodeId,
          normalizedSelection,
        }),
      }));
  }

  for (const node of graph.nodes ?? []) {
    addScore(scores, reasons, node.nodeId, 0, 'available in route graph');
    if (node.nodeId === currentNodeId) {
      addScore(scores, reasons, node.nodeId, 100, 'current page');
    }
    if (node.nodeId === dryRun.readiness.routeNodeId && node.nodeId !== currentNodeId) {
      addScore(scores, reasons, node.nodeId, 80, 'route matched page');
    }
    if (normalizedSelection.explicitNodeIds.has(node.nodeId)) {
      addScore(scores, reasons, node.nodeId, 180, 'selected by local edge model');
      const reason = normalizedSelection.reasons.get(node.nodeId);
      if (reason) {
        addReason(reasons, node.nodeId, `local edge model: ${reason}`);
      }
    } else if (normalizedSelection.edgeEndpointNodeIds.has(node.nodeId)) {
      addScore(scores, reasons, node.nodeId, 80, 'local edge model selected connected route');
    }
    if (isHighRisk(node.risk) && node.nodeId !== currentNodeId) {
      addScore(scores, reasons, node.nodeId, -30, 'higher-risk page omitted unless task-relevant');
    }
    const domainKeywords = DOMAIN_KEYWORDS[node.businessDomain] ?? [];
    if (taskText && domainKeywords.some((keyword) => taskText.includes(normalize(keyword)))) {
      addScore(scores, reasons, node.nodeId, 35, `task mentions ${node.businessDomain}`);
    }
    for (const field of node.fields ?? []) {
      if (taskText?.includes(normalize(field))) {
        addScore(scores, reasons, node.nodeId, 15, `task mentions field ${field}`);
      }
    }
    for (const actionId of node.supportedActions ?? []) {
      if (taskText?.includes(normalize(actionId))) {
        addScore(scores, reasons, node.nodeId, 10, `task mentions action ${actionId}`);
      }
    }
  }

  for (const edge of graph.edges ?? []) {
    if (edge.from === currentNodeId || edge.to === currentNodeId) {
      const fromNode = findGraphNode(graph, edge.from);
      const toNode = findGraphNode(graph, edge.to);
      addScore(scores, reasons, edge.from, adjacentRouteScore(fromNode), 'adjacent route');
      addScore(scores, reasons, edge.to, adjacentRouteScore(toNode), 'adjacent route');
    }
  }

  const sorted = [...(graph.nodes ?? [])].sort((left, right) => {
    const scoreDelta = (scores.get(right.nodeId) ?? 0) - (scores.get(left.nodeId) ?? 0);
    if (scoreDelta !== 0) {
      return scoreDelta;
    }
    return left.nodeId.localeCompare(right.nodeId);
  });
  const preferred = sorted.filter(
    (node) =>
      (node.nodeId === currentNodeId || (scores.get(node.nodeId) ?? 0) > 0) &&
      (!isHighRisk(node.risk) ||
        normalizedSelection.selectedNodeIds.has(node.nodeId) ||
        hasTaskSpecificNodeSignal({ node, taskText })),
  );
  const fallback = typeof currentNodeId === 'string' && currentNodeId.length > 0 ? sorted : [];
  const selected = (preferred.length > 0 ? preferred : fallback).slice(0, Math.max(1, limit));

  return selected.map((node) => ({
    ...node,
    routeMapReasons: reasons.get(node.nodeId) ?? ['available in route graph'],
  }));
}

function selectionOrder(selectedNodeIds, nodeId) {
  return [...selectedNodeIds].indexOf(nodeId);
}

function buildSelectedNodeReasons({ currentNodeId, nodeId, normalizedSelection }) {
  const output = [];
  if (nodeId === currentNodeId) {
    output.push('current page');
  }
  output.push('selected by route-map selection port');
  const reason = normalizedSelection.reasons.get(nodeId);
  if (reason) {
    output.push(reason);
  }
  return output;
}

function hasTaskSpecificNodeSignal({ node, taskText }) {
  if (!taskText) {
    return false;
  }
  return [...(node.fields ?? []), ...(node.supportedActions ?? [])].some((value) =>
    taskText.includes(normalize(value)),
  );
}

function addScore(scores, reasons, nodeId, score, reason) {
  scores.set(nodeId, (scores.get(nodeId) ?? 0) + score);
  addReason(reasons, nodeId, reason);
}

function addReason(reasons, nodeId, reason) {
  const currentReasons = reasons.get(nodeId) ?? [];
  if (!currentReasons.includes(reason)) {
    currentReasons.push(reason);
  }
  reasons.set(nodeId, currentReasons);
}

function adjacentRouteScore(node) {
  if (node === null) {
    return 10;
  }
  return isHighRisk(node.risk) ? 5 : 20;
}

function buildRelevantPage({ dryRun, graph, intent, node, task }) {
  return removeUndefined({
    nodeId: node.nodeId,
    displayName: node.displayName,
    businessDomain: node.businessDomain ?? null,
    risk: node.risk ?? null,
    whyRelevant: node.routeMapReasons ?? ['available in route graph'],
    sources: (graph.informationSources ?? [])
      .filter((source) => source.pageNode === node.nodeId)
      .map((source) => ({
        sourceId: source.sourceId,
        object: source.object,
        provides: source.provides ?? [],
        access: source.access ?? [],
        freshness: source.freshness ?? null,
      })),
    interactionPatterns: shouldIncludeInteractionPatterns({ dryRun, intent, node, task })
      ? buildInteractionPatterns(node.interactionPatterns)
      : undefined,
  });
}

function buildRouteCandidates({
  currentNodeId,
  graph,
  modelSelection,
  requestedIntent,
  navigationPolicy,
  selectedNodeIds,
}) {
  const normalizedSelection = normalizeModelSelection({
    currentNodeId,
    graph,
    modelSelection,
  });
  const graphRoutes = (graph.edges ?? [])
    .filter((edge) => selectedNodeIds.has(edge.from))
    .filter((edge) =>
      shouldIncludeGraphRoute({
        currentNodeId,
        edge,
        modelSelectedEdgeIds: normalizedSelection.selectedEdgeIds,
        requestedIntent,
      }),
    )
    .map((edge) => {
      const action = findAction(graph, edge.action);
      return removeUndefined({
        edgeId: edge.edgeId,
        from: edge.from,
        to: edge.to,
        action: edge.action,
        targetHint: edge.targetHint ?? null,
        locatorHints: shouldIncludeRouteLocator({ currentNodeId, requestedIntent, route: edge })
          ? buildRouteLocatorHints(edge)
          : undefined,
        risk: edge.risk ?? action?.risk ?? null,
        requiresConfirmation: action?.requiresConfirmation === true || isHighRisk(edge.risk),
        waitFor: buildWaitForHint(edge.waitFor),
      });
    });
  const graphRouteKeys = new Set(
    graphRoutes.map((route) => `${route.from}\u0000${route.to}\u0000${route.action}`),
  );
  const policyRoutes = buildPolicyRouteCandidates({
    currentNodeId,
    graphRouteKeys,
    requestedIntent,
    navigationPolicy,
    selectedNodeIds,
  });
  return [...graphRoutes, ...policyRoutes];
}

function buildStateTransitions({
  currentNodeId,
  graph,
  modelSelection,
  routeCandidates,
  selectedNodeIds,
}) {
  const normalizedSelection = normalizeModelSelection({
    currentNodeId,
    graph,
    modelSelection,
  });
  return (graph.stateTransitions ?? [])
    .filter((transition) => selectedNodeIds.has(transition.nodeId))
    .filter((transition) =>
      shouldIncludeStateTransition({
        currentNodeId,
        modelSelectedStateTransitionIds: normalizedSelection.selectedStateTransitionIds,
        routeCandidates,
        selectedNodeIds,
        transition,
      }),
    )
    .slice(0, 8)
    .map((transition) =>
      removeUndefined({
        transitionId: transition.transitionId,
        nodeId: transition.nodeId,
        trigger: transition.trigger,
        type: transition.type,
        targetState: transition.targetState,
        locatorHints: buildLocatorHints(transition.locatorHints),
        progressEvidence: takeStrings(transition.progressEvidence, 2),
        targetStateEvidence: takeStrings(transition.targetStateEvidence, 2),
        risk: transition.risk ?? null,
        requiresConfirmation: isHighRisk(transition.risk),
      }),
    );
}

function shouldIncludeStateTransition({
  currentNodeId,
  modelSelectedStateTransitionIds = new Set(),
  selectedNodeIds = new Set(),
  routeCandidates = [],
  transition,
}) {
  if (modelSelectedStateTransitionIds.has(transition.transitionId)) {
    return true;
  }
  if (
    selectedNodeIds.has(transition.nodeId) &&
    routeCandidates.some((route) => route.to === transition.nodeId || route.from === transition.nodeId)
  ) {
    return true;
  }
  if (transition.nodeId === currentNodeId) {
    return true;
  }
  return routeCandidates.some(
    (route) =>
      route.from === currentNodeId &&
      route.to === transition.nodeId &&
      !String(route.edgeId ?? '').startsWith('policy.'),
  );
}

function shouldIncludeGraphRoute({
  currentNodeId,
  edge,
  modelSelectedEdgeIds = new Set(),
  requestedIntent,
}) {
  if (modelSelectedEdgeIds.has(edge.edgeId)) {
    return true;
  }
  if (!requestedIntent || edge?.from !== currentNodeId) {
    return true;
  }
  return edge.action === requestedIntent;
}

function buildPolicyRouteCandidates({
  currentNodeId,
  graphRouteKeys,
  requestedIntent,
  navigationPolicy,
  selectedNodeIds,
}) {
  if (typeof currentNodeId !== 'string' || currentNodeId.length === 0) {
    return [];
  }
  return Object.entries(navigationPolicy?.safeNavigationIntents ?? [])
    .filter(([, intentConfig]) => selectedNodeIds.has(intentConfig?.expectedNodeId))
    .filter(([, intentConfig]) => intentConfig.expectedNodeId !== currentNodeId)
    .filter(([intentId]) => !requestedIntent || intentId === requestedIntent)
    .map(([intentId, intentConfig]) => ({
      edgeId: `policy.safeNavigation.${intentId}`,
      from: currentNodeId,
      to: intentConfig.expectedNodeId,
      action: intentId,
      targetHint: formatTargetHint(intentConfig.targetText),
      locatorHints:
        !requestedIntent || requestedIntent === intentId
          ? buildRouteLocatorHints({ nativeTool: 'click', targetHint: intentConfig.targetText })
          : undefined,
      risk: 'navigation_readonly',
      requiresConfirmation: false,
    }))
    .filter((route) => !graphRouteKeys.has(`${route.from}\u0000${route.to}\u0000${route.action}`));
}

function buildInteractionPatterns(patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) {
    return undefined;
  }
  const compactPatterns = patterns.slice(0, 2).map((pattern) =>
    removeUndefined({
      patternId: pattern.patternId,
      type: pattern.type,
      purpose: pattern.purpose,
      scope: pattern.scope,
      stateChange: pattern.stateChange,
      strategyHints: takeStrings(pattern.strategyHints, 2),
      locatorHints: buildLocatorHints(pattern.locatorHints),
      progressEvidence: takeStrings(pattern.progressEvidence, 2),
      targetStateEvidence: takeStrings(pattern.targetStateEvidence, 1),
      boundaryAction: pattern.boundaryAction
        ? removeUndefined({
            actionId: pattern.boundaryAction.actionId,
            risk: pattern.boundaryAction.risk,
            requiresConfirmation: pattern.boundaryAction.requiresConfirmation === true,
          })
        : undefined,
    }),
  );
  return compactPatterns.length > 0 ? compactPatterns : undefined;
}

function shouldIncludeInteractionPatterns({ dryRun, intent, node, task }) {
  if (!Array.isArray(node.interactionPatterns) || node.interactionPatterns.length === 0) {
    return false;
  }
  const currentNodeId = dryRun?.matchedNode?.nodeId ?? dryRun?.readiness?.routeNodeId;
  if (node.nodeId === currentNodeId) {
    return true;
  }
  const taskText = normalize(`${task ?? ''} ${intent ?? ''}`);
  return node.interactionPatterns.some((pattern) => {
    const boundaryActionId = normalize(pattern.boundaryAction?.actionId ?? '');
    const purpose = normalize(pattern.purpose ?? '');
    return (
      (purpose.length > 0 && taskText.includes(purpose)) ||
      (boundaryActionId.length > 0 && taskText.includes(boundaryActionId)) ||
      taskText.includes('category') ||
      taskText.includes('publish') ||
      taskText.includes('listing') ||
      taskText.includes('分类') ||
      taskText.includes('类目') ||
      taskText.includes('上架') ||
      taskText.includes('发布')
    );
  });
}

function buildLocatorHints(locatorHints) {
  if (!Array.isArray(locatorHints) || locatorHints.length === 0) {
    return undefined;
  }
  return locatorHints.slice(0, 2).map((locator) =>
    removeUndefined({
      kind: locator.kind,
      text: locator.text,
    }),
  );
}

function buildRouteLocatorHints(route) {
  const targetHint = typeof route?.targetHint === 'string' ? route.targetHint.trim() : '';
  if (targetHint.length === 0) {
    return undefined;
  }
  return [
    removeUndefined({
      kind: route?.nativeTool === 'click' ? 'link_or_button_text' : 'visible_text',
      text: targetHint,
    }),
  ];
}

function shouldIncludeRouteLocator({ currentNodeId, requestedIntent, route }) {
  if (route?.from !== currentNodeId) {
    return false;
  }
  return !requestedIntent || route.action === requestedIntent;
}

function buildWaitForHint(waitFor) {
  if (!waitFor || typeof waitFor !== 'object') {
    return undefined;
  }
  return removeUndefined({
    landmarks: takeStrings(waitFor.landmarks, 3),
    urlPattern: waitFor.urlPattern,
    timeoutMs: waitFor.timeoutMs,
  });
}

function takeStrings(values, limit) {
  if (!Array.isArray(values) || values.length === 0) {
    return undefined;
  }
  const selected = values
    .filter((value) => typeof value === 'string' && value.length > 0)
    .slice(0, limit);
  return selected.length > 0 ? selected : undefined;
}

function formatTargetHint(targetText) {
  if (!Array.isArray(targetText) || targetText.length === 0) {
    return null;
  }
  return targetText.join(' / ');
}

function buildActionHints({ graph, selectedNodeIds }) {
  const safeNavigationHints = [];
  const confirmRequiredHints = [];
  const blockedHints = [];

  for (const node of graph.nodes ?? []) {
    if (!selectedNodeIds.has(node.nodeId)) {
      continue;
    }
    for (const actionId of node.supportedActions ?? []) {
      const action = findAction(graph, actionId);
      if (!action) {
        continue;
      }
      const hint = {
        actionId: action.actionId,
        type: action.type,
        risk: action.risk,
        requiresConfirmation: action.requiresConfirmation === true,
        reason: buildActionReason(action),
      };
      if (isBlockedAction(action)) {
        blockedHints.push(hint);
      } else if (hint.requiresConfirmation || isHighRisk(action.risk)) {
        confirmRequiredHints.push(hint);
      } else if (action.type === 'navigation' || action.type === 'info') {
        safeNavigationHints.push(hint);
      }
    }
  }

  return {
    blockedHints,
    confirmRequiredHints,
    safeNavigationHints,
  };
}

function buildActionReason(action) {
  if (isBlockedAction(action)) {
    return 'blocked high-risk/write action';
  }
  if (action.requiresConfirmation === true || isHighRisk(action.risk)) {
    return 'requires confirmation';
  }
  return 'read-only hint';
}

function isBlockedAction(action) {
  return action.type === 'control' && isHighRisk(action.risk);
}

function isHighRisk(risk) {
  return ['L2', 'L3', 'L4'].includes(risk);
}

function buildRecoveryGuards({ dryRun }) {
  const guards = [
    {
      guard: 'snapshot_over_route_map',
      hint: 'Trust live snapshot if it conflicts with RouteMap.',
      severity: 'info',
    },
  ];
  const failure = dryRun.readiness.readinessFailure;
  if (failure?.code) {
    guards.push({
      guard: failure.code,
      hint: failure.recoveryHint ?? 'request a fresh snapshot before planning',
      severity: failure.layer === 'safety/policy' ? 'stop' : 'warning',
    });
  }
  if (dryRun.readiness.sourceReady !== true) {
    guards.push({
      guard: 'source_not_ready',
      hint: 'Request a fresh BrowserOS snapshot before answering.',
      severity: 'warning',
    });
  }
  return guards;
}

function buildCacheHints({ graph, selectedNodes }) {
  return selectedNodes.map((node) => {
    const sources = (graph.informationSources ?? []).filter(
      (source) => source.pageNode === node.nodeId,
    );
    return {
      kind: sources.length > 0 ? 'source' : 'none',
      nodeId: node.nodeId,
      sourceIds: sources.map((source) => source.sourceId),
      freshness: sources[0]?.freshness ?? null,
    };
  });
}

function buildMissingEvidence({ dryRun, selectedNodes }) {
  const missing = [];
  for (const landmark of dryRun.readiness.missingSourceLandmarks ?? []) {
    missing.push(`missing source landmark: ${landmark}`);
  }
  if (dryRun.matchedNode.nodeId === null) {
    missing.push('current page is not matched to the official RouteGraph');
  }
  if (selectedNodes.length === 0) {
    missing.push('no relevant route graph nodes selected');
  }
  return missing;
}

function buildConfidence({ dryRun, relevantPages, task }) {
  const basis = [];
  let score = 0.35;
  if (dryRun.readiness.routeReached) {
    score += 0.2;
    basis.push('route reached');
  }
  if (dryRun.readiness.sourceReady) {
    score += 0.25;
    basis.push('source ready');
  }
  if (dryRun.readiness.graphVerified) {
    score += 0.1;
    basis.push('graph verified');
  }
  if (task) {
    score += 0.05;
    basis.push('task hint provided');
  }
  if (relevantPages.length > 1) {
    score += 0.05;
    basis.push('adjacent or related pages included');
  }
  return {
    score: Math.min(1, Math.round(score * 100) / 100),
    basis,
  };
}

function applyTokenBudget(routeMap) {
  updateTokenBudgetMetrics(routeMap);
  if (
    routeMap.tokenBudget.routeMapTokens <= routeMap.tokenBudget.maxRouteMapTokens &&
    routeMap.tokenBudget.assistiveContextTokens <= routeMap.tokenBudget.maxAssistiveContextTokens
  ) {
    routeMap.tokenBudget.overBudget = false;
    return;
  }

  routeMap.tokenBudget.overBudget = true;
  compactInteractionPatternsForBudget(routeMap);
  updateTokenBudgetMetrics(routeMap);
  compactStateTransitionsForBudget(routeMap);
  updateTokenBudgetMetrics(routeMap);
  compactWaitForForBudget(routeMap);
  updateTokenBudgetMetrics(routeMap);
  compactReasonsForBudget(routeMap);
  updateTokenBudgetMetrics(routeMap);

  while (
    routeMap.relevantPages.length > 2 &&
    routeMap.tokenBudget.routeMapTokens > routeMap.tokenBudget.maxRouteMapTokens
  ) {
    const removed = routeMap.relevantPages.pop();
    routeMap.tokenBudget.trimmed.push(`removed relevant page ${removed.nodeId}`);
    const selectedNodeIds = new Set(routeMap.relevantPages.map((page) => page.nodeId));
    routeMap.routeCandidates = routeMap.routeCandidates.filter((route) =>
      selectedNodeIds.has(route.from),
    );
    routeMap.stateTransitions = routeMap.stateTransitions.filter((transition) =>
      selectedNodeIds.has(transition.nodeId),
    );
    updateTokenBudgetMetrics(routeMap);
  }
  if (
    routeMap.tokenBudget.routeMapTokens <= routeMap.tokenBudget.maxRouteMapTokens &&
    routeMap.tokenBudget.assistiveContextTokens <= routeMap.tokenBudget.maxAssistiveContextTokens
  ) {
    routeMap.tokenBudget.overBudget = false;
    return;
  }
  if (routeMap.tokenBudget.overBudget) {
    routeMap.warnings.push('RouteMap exceeds token budget after safe trimming');
  }
}

function updateTokenBudgetMetrics(routeMap) {
  const tokens = estimateTokens(JSON.stringify(stripTokenBudget(routeMap)));
  routeMap.tokenBudget.routeMapTokens = tokens;
  routeMap.tokenBudget.assistiveContextTokens = tokens;
}

function compactInteractionPatternsForBudget(routeMap) {
  if (routeMap.tokenBudget.routeMapTokens <= routeMap.tokenBudget.maxRouteMapTokens) {
    return;
  }
  let changed = false;
  for (const page of routeMap.relevantPages ?? []) {
    for (const pattern of page.interactionPatterns ?? []) {
      if (pattern.locatorHints !== undefined) {
        delete pattern.locatorHints;
        changed = true;
      }
      changed = trimArrayProperty(pattern, 'strategyHints', 1) || changed;
      changed = trimArrayProperty(pattern, 'progressEvidence', 1) || changed;
      changed = trimArrayProperty(pattern, 'targetStateEvidence', 1) || changed;
    }
  }
  if (changed) {
    routeMap.tokenBudget.trimmed.push('compacted interaction pattern hints');
  }
}

function compactStateTransitionsForBudget(routeMap) {
  if (routeMap.tokenBudget.routeMapTokens <= routeMap.tokenBudget.maxRouteMapTokens) {
    return;
  }
  let changed = false;
  for (const transition of routeMap.stateTransitions ?? []) {
    if (transition.locatorHints !== undefined) {
      delete transition.locatorHints;
      changed = true;
    }
    changed = trimArrayProperty(transition, 'progressEvidence', 1) || changed;
    changed = trimArrayProperty(transition, 'targetStateEvidence', 1) || changed;
    if (transition.waitFor?.landmarks) {
      changed = trimArrayProperty(transition.waitFor, 'landmarks', 1) || changed;
    }
  }
  if (changed) {
    routeMap.tokenBudget.trimmed.push('compacted state transition hints');
  }
}

function compactWaitForForBudget(routeMap) {
  if (routeMap.tokenBudget.routeMapTokens <= routeMap.tokenBudget.maxRouteMapTokens) {
    return;
  }
  let changed = false;
  for (const route of routeMap.routeCandidates ?? []) {
    if (!route.waitFor) {
      continue;
    }
    const compactWaitFor = removeUndefined({
      urlPattern: route.waitFor.urlPattern,
    });
    if (Object.keys(compactWaitFor).length === 0) {
      delete route.waitFor;
    } else {
      route.waitFor = compactWaitFor;
    }
    changed = true;
  }
  if (changed) {
    routeMap.tokenBudget.trimmed.push('compacted route waitFor hints');
  }
}

function compactReasonsForBudget(routeMap) {
  if (routeMap.tokenBudget.routeMapTokens <= routeMap.tokenBudget.maxRouteMapTokens) {
    return;
  }
  let changed = false;
  for (const page of routeMap.relevantPages ?? []) {
    changed = trimArrayProperty(page, 'whyRelevant', 2) || changed;
  }
  if (changed) {
    routeMap.tokenBudget.trimmed.push('compacted relevance reasons');
  }
}

function trimArrayProperty(object, property, maxItems) {
  if (!Array.isArray(object?.[property]) || object[property].length <= maxItems) {
    return false;
  }
  object[property] = object[property].slice(0, maxItems);
  return true;
}

function stripTokenBudget(routeMap) {
  return {
    ...routeMap,
    tokenBudget: undefined,
  };
}

export function estimateTokens(text) {
  if (typeof text !== 'string' || text.length === 0) {
    return 0;
  }
  return Math.ceil(text.length / 4);
}

export function findRedactionLeaks(value) {
  const text = JSON.stringify(value);
  return LEAK_PATTERNS.filter((entry) => entry.pattern.test(text)).map((entry) => entry.label);
}

function findAction(graph, actionId) {
  return (graph.actions ?? []).find((action) => action.actionId === actionId) ?? null;
}

function findGraphNode(graph, nodeId) {
  if (typeof nodeId !== 'string') {
    return null;
  }
  return (graph.nodes ?? []).find((node) => node.nodeId === nodeId) ?? null;
}

function inferIntent(task) {
  const normalized = normalize(task ?? '');
  for (const [domain, keywords] of Object.entries(DOMAIN_KEYWORDS)) {
    if (keywords.some((keyword) => normalized.includes(normalize(keyword)))) {
      return `inspect_${domain}`;
    }
  }
  return null;
}

function normalize(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase();
}

function getUrlPath(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

function removeUndefined(value) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));
}
