const DEFAULT_PATH_LIMIT = 6;
const DEFAULT_MAX_DEPTH = 4;

export function buildRouteMapSelectionPortInput({
  currentNodeId,
  graph,
  routeMap = null,
  task,
  maxDepth = DEFAULT_MAX_DEPTH,
  pathLimit = DEFAULT_PATH_LIMIT,
} = {}) {
  const candidatePaths = buildCandidatePaths({
    currentNodeId,
    graph,
    maxDepth,
    pathLimit,
    task,
  });
  return {
    candidatePaths,
    currentNodeId: currentNodeId ?? null,
    task: task ?? null,
    routeMapSummary: routeMap
      ? {
          currentPage: routeMap.currentPage,
          taskHint: routeMap.taskHint,
          tokenBudget: routeMap.tokenBudget,
        }
      : null,
  };
}

export function selectRouteMapDeterministically({
  currentNodeId,
  graph,
  routeMap = null,
  task,
  maxDepth = DEFAULT_MAX_DEPTH,
  pathLimit = DEFAULT_PATH_LIMIT,
} = {}) {
  const portInput = buildRouteMapSelectionPortInput({
    currentNodeId,
    graph,
    maxDepth,
    pathLimit,
    routeMap,
    task,
  });
  const selectedPath = portInput.candidatePaths[0] ?? null;
  if (!selectedPath) {
    return {
      candidatePaths: [],
      selection: null,
      warning: 'no graph path candidate matched the current task',
    };
  }
  return {
    candidatePaths: portInput.candidatePaths,
    selection: selectionFromPath(selectedPath),
    warning: null,
  };
}

export function selectionFromPath(path) {
  return {
    intent: path.intent,
    selectedNodeIds: path.nodeIds,
    selectedEdgeIds: path.edgeIds,
    selectedStateTransitionIds: path.stateTransitionIds,
    reasons: Object.fromEntries(
      [
        ...path.nodeIds.map((nodeId) => [nodeId, path.reasons[nodeId] ?? path.reason]),
        ...path.edgeIds.map((edgeId) => [edgeId, path.reasons[edgeId] ?? path.reason]),
        ...path.stateTransitionIds.map((transitionId) => [
          transitionId,
          path.reasons[transitionId] ?? path.reason,
        ]),
      ].filter(([id]) => typeof id === 'string' && id.length > 0),
    ),
    warnings: path.warnings,
  };
}

export function buildCandidatePaths({
  currentNodeId,
  graph,
  maxDepth = DEFAULT_MAX_DEPTH,
  pathLimit = DEFAULT_PATH_LIMIT,
  task,
} = {}) {
  if (!graph || typeof currentNodeId !== 'string' || currentNodeId.length === 0) {
    return [];
  }
  const nodeById = new Map((graph.nodes ?? []).map((node) => [node.nodeId, node]));
  if (!nodeById.has(currentNodeId)) {
    return [];
  }
  const edgeById = new Map((graph.edges ?? []).map((edge) => [edge.edgeId, edge]));
  const taskTerms = tokenizeTask(task);
  const scoredNodes = new Map();
  for (const node of graph.nodes ?? []) {
    scoredNodes.set(node.nodeId, scoreNodeForTask({ graph, node, taskTerms }));
  }
  const adjacency = new Map();
  for (const edge of graph.edges ?? []) {
    if (!adjacency.has(edge.from)) {
      adjacency.set(edge.from, []);
    }
    adjacency.get(edge.from).push(edge);
  }
  const queue = [
    {
      edgeIds: [],
      nodeIds: [currentNodeId],
      riskPenalty: 0,
    },
  ];
  const paths = [];
  while (queue.length > 0) {
    const path = queue.shift();
    const nodeId = path.nodeIds.at(-1);
    const depth = path.edgeIds.length;
    if (depth > 0) {
      const targetScore = scoredNodes.get(nodeId)?.score ?? 0;
      const edgeScore = path.edgeIds.reduce(
        (score, edgeId) => score + scoreEdgeForTask({ edge: edgeById.get(edgeId), taskTerms }),
        0,
      );
      const score = targetScore + edgeScore - path.riskPenalty - depth * 2;
      if (score > 0) {
        paths.push(
          buildCandidatePath({
            currentNodeId,
            edgeById,
            graph,
            nodeById,
            path,
            score,
            scoredNodes,
            taskTerms,
          }),
        );
      }
    }
    if (depth >= maxDepth) {
      continue;
    }
    for (const edge of adjacency.get(nodeId) ?? []) {
      if (path.nodeIds.includes(edge.to)) {
        continue;
      }
      queue.push({
        edgeIds: [...path.edgeIds, edge.edgeId],
        nodeIds: [...path.nodeIds, edge.to],
        riskPenalty: path.riskPenalty + edgeRiskPenalty(edge),
      });
    }
  }
  return paths
    .sort((left, right) => right.score - left.score || left.edgeIds.length - right.edgeIds.length)
    .slice(0, pathLimit);
}

function buildCandidatePath({
  currentNodeId,
  edgeById,
  graph,
  nodeById,
  path,
  score,
  scoredNodes,
  taskTerms,
}) {
  const terminalNodeId = path.nodeIds.at(-1);
  const stateTransitionIds = selectStateTransitionsForPath({
    graph,
    nodeIds: path.nodeIds,
    taskTerms,
  });
  const reasons = {};
  for (const nodeId of path.nodeIds) {
    reasons[nodeId] =
      nodeId === currentNodeId
        ? 'current page on selected graph path'
        : scoredNodes.get(nodeId)?.reason ?? 'node lies on selected graph path';
  }
  for (const edgeId of path.edgeIds) {
    const edge = edgeById.get(edgeId);
    reasons[edgeId] = edge
      ? `route step toward ${edge.to}: ${edge.targetHint ?? edge.action}`
      : 'route step on selected graph path';
  }
  for (const transitionId of stateTransitionIds) {
    reasons[transitionId] = 'same-page state guidance on selected graph path';
  }
  const riskyEdges = path.edgeIds
    .map((edgeId) => edgeById.get(edgeId))
    .filter((edge) => edge && isHighRisk(edge.risk));
  return {
    pathId: `path.${path.nodeIds.join('__')}`,
    currentNodeId,
    targetNodeId: terminalNodeId,
    nodeIds: path.nodeIds,
    edgeIds: path.edgeIds,
    stateTransitionIds,
    score: Math.round(score * 100) / 100,
    intent: inferPathIntent({
      edge: edgeById.get(path.edgeIds[0]),
      node: nodeById.get(terminalNodeId),
    }),
    reason: scoredNodes.get(terminalNodeId)?.reason ?? 'best graph path for task evidence',
    reasons,
    warnings: riskyEdges.map(
      (edge) => `${edge.action} crosses a ${edge.risk} boundary and requires confirmation`,
    ),
  };
}

function selectStateTransitionsForPath({ graph, nodeIds, taskTerms }) {
  const selected = [];
  const nodeIdSet = new Set(nodeIds);
  for (const transition of graph.stateTransitions ?? []) {
    if (!nodeIdSet.has(transition.nodeId)) {
      continue;
    }
    const score = scoreTextForTask({
      taskTerms,
      text: [
        transition.trigger,
        transition.type,
        transition.targetState,
        ...(transition.progressEvidence ?? []),
        ...(transition.targetStateEvidence ?? []),
      ].join(' '),
    });
    if (score > 0 || nodeIds.includes(transition.nodeId)) {
      selected.push(transition.transitionId);
    }
    if (selected.length >= 6) {
      break;
    }
  }
  return selected;
}

function scoreNodeForTask({ graph, node, taskTerms }) {
  const nodeText = [
    node.nodeId,
    node.displayName,
    node.businessDomain,
    ...(node.fields ?? []),
    ...(node.supportedActions ?? []),
    ...(node.match?.urlPatterns ?? []),
    ...(node.match?.titleHints ?? []),
    ...(node.match?.landmarks ?? []),
    ...(node.interactionPatterns ?? []).flatMap((pattern) => [
      pattern.patternId,
      pattern.type,
      pattern.purpose,
      ...(pattern.strategyHints ?? []),
      ...(pattern.progressEvidence ?? []),
      ...(pattern.targetStateEvidence ?? []),
      pattern.boundaryAction?.actionId,
    ]),
    ...(graph.informationSources ?? [])
      .filter((source) => source.pageNode === node.nodeId)
      .flatMap((source) => [source.object, ...(source.provides ?? [])]),
  ].join(' ');
  const score = scoreTextForTask({ taskTerms, text: nodeText }) - nodeRiskPenalty(node);
  return {
    reason: score > 0 ? 'task terms match graph node capabilities and landmarks' : null,
    score,
  };
}

function scoreEdgeForTask({ edge, taskTerms }) {
  if (!edge) {
    return 0;
  }
  return scoreTextForTask({
    taskTerms,
    text: [edge.action, edge.targetHint, edge.to, edge.waitFor?.urlPattern].join(' '),
  });
}

function scoreTextForTask({ taskTerms, text }) {
  const normalizedText = normalize(text);
  if (!normalizedText || taskTerms.length === 0) {
    return 0;
  }
  let score = 0;
  for (const term of taskTerms) {
    if (normalizedText.includes(term)) {
      score += term.length >= 3 ? 12 : 8;
    }
  }
  return score;
}

function tokenizeTask(task) {
  const text = normalize(task);
  const terms = new Set();
  for (const token of text.split(/[^0-9a-z\u4e00-\u9fff]+/u)) {
    if (token.length >= 2) {
      terms.add(token);
    }
  }
  for (const char of text.match(/[\u4e00-\u9fff]/gu) ?? []) {
    terms.add(char);
  }
  return [...terms].filter((term) => !isWeakTerm(term));
}

function isWeakTerm(term) {
  return ['一个', '一件', '一下', '查看', '帮我', '进行', '商品'].includes(term);
}

function inferPathIntent({ edge, node }) {
  if (edge?.action) {
    return edge.action;
  }
  if (node?.businessDomain) {
    return `inspect_${node.businessDomain}`;
  }
  return null;
}

function edgeRiskPenalty(edge) {
  return isHighRisk(edge.risk) ? 8 : 0;
}

function nodeRiskPenalty(node) {
  return isHighRisk(node.risk) ? 4 : 0;
}

function isHighRisk(risk) {
  return ['L2', 'L3', 'L4'].includes(risk);
}

function normalize(value) {
  return String(value ?? '').trim().toLowerCase();
}
