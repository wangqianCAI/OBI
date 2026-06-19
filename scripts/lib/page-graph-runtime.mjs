export function deriveObservation(rawResult) {
  const activePageResult = rawResult.toolResults.get_active_page;
  const snapshotResult = rawResult.toolResults.take_snapshot;
  const page = activePageResult.structuredContent.page;
  const snapshot = snapshotResult.structuredContent.snapshot;
  const sanitizedSnapshot = sanitizeSnapshot(snapshot, rawResult.redaction);

  return {
    schemaVersion: rawResult.schemaVersion,
    observationId: rawResult.observationId,
    capturedAt: rawResult.capturedAt,
    platform: rawResult.platform,
    envId: rawResult.envId,
    shop: rawResult.shop,
    page: {
      pageId: page.pageId,
      url: page.url,
      title: page.title,
      pageKey: rawResult.derived.pageKey,
      readyState: page.isLoading === true ? 'loading' : 'complete',
    },
    snapshot: {
      sourceTool: 'take_snapshot',
      text: sanitizedSnapshot.text,
      lines: sanitizedSnapshot.lines,
      truncated: snapshot.truncated,
      tokenEstimate: rawResult.metrics.snapshotTokenEstimate,
    },
    landmarks: rawResult.derived.landmarks,
    tables: rawResult.derived.tables,
    redaction: rawResult.redaction,
    source: {
      toolCallIds: [activePageResult.toolCallId, snapshotResult.toolCallId],
      nativeTools: [activePageResult.nativeTool, snapshotResult.nativeTool],
    },
  };
}

function sanitizeSnapshot(snapshot, redaction) {
  if (redaction?.status !== 'applied') {
    return {
      text: snapshot.text,
      lines: snapshot.lines,
    };
  }

  return {
    text: sanitizeText(snapshot.text, redaction.maskedKinds),
    lines: (snapshot.lines ?? []).map((line) => sanitizeText(line, redaction.maskedKinds)),
  };
}

function sanitizeText(text, maskedKinds = []) {
  if (typeof text !== 'string') {
    return text;
  }

  let output = text;
  const kinds = new Set(maskedKinds);

  if (kinds.has('order_id')) {
    output = output.replace(/\bORD-\d+\b/g, 'ORDER_ID_MASKED');
  }
  if (kinds.has('custom')) {
    output = output
      .replace(/\bPKG-\d+\b/g, 'PACKAGE_ID_MASKED')
      .replace(/\bTH\d{3,}\b/g, 'TRACKING_NUMBER_MASKED');
  }
  if (kinds.has('price')) {
    output = output.replace(/\b(amount|payment|price)\s+\d+(?:\.\d{2})?\b/gi, '$1 PRICE_MASKED');
  }

  return output;
}

export function matchGraphNode(observation, graph) {
  const landmarks = getLandmarkTexts(observation);

  for (const candidate of graph.nodes) {
    const { match } = candidate;
    const urlMatches = match.urlPatterns.some((pattern) => observation.page.url.includes(pattern));
    const titleMatches = match.titleHints.some((hint) => observation.page.title.includes(hint));
    const landmarkMatches = getSourceEvidenceFromTexts(landmarks, match).ready;

    if (urlMatches && landmarkMatches) {
      return {
        nodeId: candidate.nodeId,
        confidence: titleMatches ? 1 : 0.9,
      };
    }
  }

  return {
    nodeId: null,
    confidence: 0,
  };
}

export function evaluateNodeReadiness({ expectedNodeId, graph, observation }) {
  const matchedNode = matchGraphNode(observation, graph);
  const expectedNode = expectedNodeId
    ? graph.nodes?.find((candidate) => candidate.nodeId === expectedNodeId)
    : null;
  const routeNode = expectedNode ?? findRouteMatchedNode(observation, graph);
  const routeEvidence = routeNode ? getRouteEvidence(observation, routeNode) : null;
  const sourceNode = routeNode ?? findGraphNode(graph, matchedNode.nodeId);
  const sourceEvidence = sourceNode ? getSourceEvidence(observation, sourceNode) : null;
  const routeReached =
    routeEvidence?.urlMatches === true &&
    (routeEvidence?.titleMatches === true || sourceEvidence?.ready === true);
  const sourceReady =
    matchedNode.nodeId !== null &&
    matchedNode.nodeId === sourceNode?.nodeId &&
    sourceEvidence?.ready === true;
  const graphVerified =
    matchedNode.nodeId !== null && (expectedNodeId ? matchedNode.nodeId === expectedNodeId : true);

  return {
    expectedNodeId: expectedNodeId ?? null,
    graphVerified,
    matchedNode,
    missingSourceLandmarks: sourceEvidence?.missingLandmarks ?? [],
    readinessFailure: classifyReadinessFailure({
      graphVerified,
      matchedNode,
      routeReached,
      sourceReady,
    }),
    routeEvidence,
    routeNodeId: routeNode?.nodeId ?? null,
    routeReached,
    sourceReady,
  };
}

export function findGraphEdge(graph, edgeId) {
  return graph.edges.find((edge) => edge.edgeId === edgeId) ?? null;
}

export function edgeWaitSatisfied(observation, edge) {
  return (
    getMissingWaitLandmarks(observation, edge).length === 0 && edgeUrlSatisfied(observation, edge)
  );
}

export function getMissingWaitLandmarks(observation, edge) {
  const landmarks = getLandmarkTexts(observation);
  const expectedLandmarks = edge.waitFor?.landmarks ?? [];
  return expectedLandmarks.filter(
    (expected) => !landmarks.some((actual) => actual.includes(expected.toLowerCase())),
  );
}

export function verifyTransition({ afterObservation, beforeNodeId, edgeId, graph }) {
  const edge = findGraphEdge(graph, edgeId);
  if (edge === null) {
    return {
      ok: false,
      beforeNodeId,
      edgeId,
      expectedAfterNodeId: null,
      actualAfterNodeId: null,
      missingWaitFor: [],
      failure: {
        layer: 'configuration',
        code: 'page_graph_edge_not_found',
        message: `Page graph edge not found: ${edgeId}`,
        recoveryHint: 'check PageGraph fixture or action routing',
      },
    };
  }

  const matchedNode = matchGraphNode(afterObservation, graph);
  const missingWaitFor = getMissingWaitLandmarks(afterObservation, edge);
  const urlSatisfied = edgeUrlSatisfied(afterObservation, edge);
  const ok =
    edge.from === beforeNodeId &&
    edge.to === matchedNode.nodeId &&
    missingWaitFor.length === 0 &&
    urlSatisfied;

  if (ok) {
    return {
      ok: true,
      beforeNodeId,
      edgeId,
      expectedAfterNodeId: edge.to,
      actualAfterNodeId: matchedNode.nodeId,
      matchConfidence: matchedNode.confidence,
      missingWaitFor,
      recovery: edge.recovery,
    };
  }

  return {
    ok: false,
    beforeNodeId,
    edgeId,
    expectedAfterNodeId: edge.to,
    actualAfterNodeId: matchedNode.nodeId,
    matchConfidence: matchedNode.confidence,
    missingWaitFor,
    recovery: edge.recovery,
    failure: classifyTransitionFailure({
      actualAfterNodeId: matchedNode.nodeId,
      edge,
      missingWaitFor,
      urlSatisfied,
    }),
  };
}

export function classifyTransitionFailure({
  actualAfterNodeId,
  edge,
  missingWaitFor,
  urlSatisfied,
}) {
  if (actualAfterNodeId !== edge.to) {
    return {
      layer: 'page/context',
      code: 'expected_page_not_reached',
      message: 'The expected page graph node was not reached after the action.',
      recoveryHint: edge.recovery?.join(', ') ?? 'take_snapshot, search_dom, go_back',
    };
  }

  if (missingWaitFor.length > 0 || !urlSatisfied) {
    return {
      layer: 'page/context',
      code: 'expected_landmarks_not_observed',
      message: 'The expected page node matched, but required transition landmarks were missing.',
      recoveryHint: edge.recovery?.join(', ') ?? 'take_snapshot, search_dom, go_back',
    };
  }

  return {
    layer: 'page/context',
    code: 'transition_expectation_failed',
    message: 'The transition expectation failed for an unspecified page/context reason.',
    recoveryHint: edge.recovery?.join(', ') ?? 'take_snapshot',
  };
}

export function buildSummaryCacheRecord(observation, matchedNode) {
  const tabCounts = extractTabCounts(observation);
  const rows = observation.tables?.[0]?.rows ?? [];
  const capturedAt = observation.capturedAt;
  const expiresAt = new Date(Date.parse(capturedAt) + 10 * 60 * 1000).toISOString();
  const platform = getPlatformId(observation);
  const shopId = getShopId(observation);
  const productCount = pickCount(tabCounts, [
    'active',
    'on_sale',
    'onsale',
    '在售',
    '出售中',
    'all',
    '全部',
  ]);

  return {
    schemaVersion: 1,
    cacheKey: `${platform}:${shopId}:product_manage:summary`,
    cacheType: 'summary',
    platform: observation.platform,
    envId: observation.envId,
    logicalContextId: `${platform}:${shopId}`,
    sessionContextId: 'session-fixture-001',
    pageKey: observation.page.pageKey,
    sourceObservationId: observation.observationId,
    capturedAt,
    expiresAt,
    status: 'fresh',
    source: {
      kind: 'live_refresh',
      toolCallIds: observation.source.toolCallIds,
      nativeTools: observation.source.nativeTools,
    },
    redaction: {
      status: observation.redaction.status,
      policyId: observation.redaction.policyId,
    },
    payload: {
      matchedNodeId: matchedNode.nodeId,
      sourceId: `${platform}.product.manage.visible-summary`,
      activeTab: 'active',
      tabCounts,
      visibleRowCount: rows.length,
      questionReadyMetrics: {
        productCount,
      },
    },
  };
}

export function buildOrderSummaryCacheRecord(observation, matchedNode) {
  const tabCounts = extractTabCounts(observation);
  const rows = observation.tables?.[0]?.rows ?? [];
  const capturedAt = observation.capturedAt;
  const expiresAt = new Date(Date.parse(capturedAt) + 10 * 60 * 1000).toISOString();
  const { statusCounts, visibleUnclassified } = summarizeOrderStatuses(rows);
  const platform = getPlatformId(observation);
  const shopId = getShopId(observation);
  const orderCount = pickCount(tabCounts, ['all', '全部', '全部订单', 'orders', 'order']);

  return {
    schemaVersion: 1,
    cacheKey: `${platform}:${shopId}:order_manage:summary`,
    cacheType: 'summary',
    platform: observation.platform,
    envId: observation.envId,
    logicalContextId: `${platform}:${shopId}`,
    sessionContextId: 'session-fixture-001',
    pageKey: observation.page.pageKey,
    sourceObservationId: observation.observationId,
    capturedAt,
    expiresAt,
    status: 'fresh',
    source: {
      kind: 'live_refresh',
      toolCallIds: observation.source.toolCallIds,
      nativeTools: observation.source.nativeTools,
    },
    redaction: {
      status: observation.redaction.status,
      policyId: observation.redaction.policyId,
    },
    payload: {
      matchedNodeId: matchedNode.nodeId,
      sourceId: `${platform}.order.manage.visible-summary`,
      activeTab: 'all',
      tabCounts,
      visibleRowCount: rows.length,
      statusCounts,
      visibleUnclassified,
      questionReadyMetrics: {
        orderCount,
        visibleClassifiedOrderRows: rows.length - visibleUnclassified.length,
        visibleUnclassifiedOrderRows: visibleUnclassified.length,
      },
      extractionNotes:
        visibleUnclassified.length > 0
          ? ['unknown statuses are retained in visibleUnclassified instead of guessed']
          : [],
    },
  };
}

export function buildLogisticsSummaryCacheRecord(observation, matchedNode) {
  const tabCounts = extractTabCounts(observation);
  const rows = observation.tables?.[0]?.rows ?? [];
  const capturedAt = observation.capturedAt;
  const expiresAt = new Date(Date.parse(capturedAt) + 10 * 60 * 1000).toISOString();
  const { statusCounts, visibleUnclassified } = summarizeStatusFamilies(rows);
  const platform = getPlatformId(observation);
  const shopId = getShopId(observation);
  const packageCount = pickCount(tabCounts, [
    'all_packages',
    'all',
    '全部包裹',
    '全部物流',
    'packages',
  ]);

  return {
    schemaVersion: 1,
    cacheKey: `${platform}:${shopId}:logistics_manage:summary`,
    cacheType: 'summary',
    platform: observation.platform,
    envId: observation.envId,
    logicalContextId: `${platform}:${shopId}`,
    sessionContextId: 'session-fixture-001',
    pageKey: observation.page.pageKey,
    sourceObservationId: observation.observationId,
    capturedAt,
    expiresAt,
    status: 'fresh',
    source: {
      kind: 'live_refresh',
      toolCallIds: observation.source.toolCallIds,
      nativeTools: observation.source.nativeTools,
    },
    redaction: {
      status: observation.redaction.status,
      policyId: observation.redaction.policyId,
    },
    payload: {
      matchedNodeId: matchedNode.nodeId,
      sourceId: `${platform}.logistics.manage.visible-summary`,
      activeTab: 'all_packages',
      tabCounts,
      visibleRowCount: rows.length,
      statusCounts,
      visibleUnclassified,
      questionReadyMetrics: {
        packageCount,
        deliveryFailedPackages: statusCounts.delivery_failed ?? 0,
        visibleClassifiedPackageRows: rows.length - visibleUnclassified.length,
        visibleUnclassifiedPackageRows: visibleUnclassified.length,
      },
      extractionNotes:
        visibleUnclassified.length > 0
          ? ['unknown logistics statuses are retained in visibleUnclassified instead of guessed']
          : [],
    },
  };
}

export function buildShopOverviewCacheRecord(cacheRecords, options = {}) {
  const productCache = findCacheByDomain(cacheRecords, 'product.manage');
  const orderCache = findCacheByDomain(cacheRecords, 'order.manage');
  const logisticsCache = findCacheByDomain(cacheRecords, 'logistics.manage');
  const sourceCaches = [productCache, orderCache, logisticsCache];
  const baseCache = productCache ?? orderCache ?? logisticsCache;

  if (!baseCache || sourceCaches.some((record) => record === null)) {
    throw new Error('shop overview requires product, order, and logistics summary caches');
  }

  const capturedAt =
    options.capturedAt ??
    maxIso(sourceCaches.map((record) => record.capturedAt).filter((value) => value !== undefined));
  const expiresAt =
    options.expiresAt ??
    minIso(sourceCaches.map((record) => record.expiresAt).filter((value) => value !== undefined));

  return {
    schemaVersion: 1,
    cacheKey: `${baseCache.logicalContextId}:shop_overview:summary`,
    cacheType: 'overview',
    platform: baseCache.platform,
    envId: baseCache.envId,
    logicalContextId: baseCache.logicalContextId,
    sessionContextId: baseCache.sessionContextId,
    pageKey: 'shop_overview',
    capturedAt,
    expiresAt,
    status: sourceCaches.every((record) => record.status === 'fresh') ? 'fresh' : 'stale',
    source: {
      kind: 'cache',
      toolCallIds: [],
      nativeTools: [],
    },
    redaction: {
      status: sourceCaches.every((record) => record.redaction?.status === 'applied')
        ? 'applied'
        : 'not_applied',
      policyId: uniqueValues(sourceCaches.map((record) => record.redaction?.policyId)).join('+'),
    },
    payload: {
      sourceId: `${baseCache.platform}.shop.overview.derived-summary`,
      sourceCacheKeys: sourceCaches.map((record) => record.cacheKey),
      sourceCapturedAt: Object.fromEntries(
        sourceCaches.map((record) => [record.payload.matchedNodeId, record.capturedAt]),
      ),
      sections: {
        product: {
          productCount: productCache.payload.questionReadyMetrics.productCount,
          draftProducts: productCache.payload.tabCounts.draft ?? 0,
          visibleRowCount: productCache.payload.visibleRowCount,
        },
        order: {
          orderCount: orderCache.payload.questionReadyMetrics.orderCount,
          pendingShipmentOrders: orderCache.payload.tabCounts.pending_shipment ?? 0,
          statusCounts: orderCache.payload.statusCounts,
          visibleUnclassified: orderCache.payload.visibleUnclassified,
        },
        logistics: {
          packageCount: logisticsCache.payload.questionReadyMetrics.packageCount,
          deliveryFailedPackages:
            logisticsCache.payload.questionReadyMetrics.deliveryFailedPackages,
          statusCounts: logisticsCache.payload.statusCounts,
          visibleUnclassified: logisticsCache.payload.visibleUnclassified,
        },
      },
      questionReadyMetrics: {
        productCount: productCache.payload.questionReadyMetrics.productCount,
        orderCount: orderCache.payload.questionReadyMetrics.orderCount,
        packageCount: logisticsCache.payload.questionReadyMetrics.packageCount,
        deliveryFailedPackages: logisticsCache.payload.questionReadyMetrics.deliveryFailedPackages,
        visibleUnclassifiedOrderRows:
          orderCache.payload.questionReadyMetrics.visibleUnclassifiedOrderRows,
        visibleUnclassifiedLogisticsRows:
          logisticsCache.payload.questionReadyMetrics.visibleUnclassifiedPackageRows,
      },
      freshness: {
        earliestExpiresAt: expiresAt,
        derivedFromFreshCaches: sourceCaches.every((record) => record.status === 'fresh'),
      },
    },
  };
}

export function createNodeDryRun({ expectedNodeId, graph, observation }) {
  const readiness = evaluateNodeReadiness({ expectedNodeId, graph, observation });
  const matchedNode = readiness.matchedNode;
  const cacheCandidate = readiness.sourceReady
    ? buildCacheCandidate(observation, matchedNode)
    : null;
  const warnings = [];
  if (matchedNode.nodeId === null) {
    warnings.push('page graph node not matched');
  }
  if (!readiness.sourceReady && readiness.routeReached) {
    warnings.push('page graph route reached but source landmarks not ready');
  }

  return {
    observationId: observation.observationId,
    page: observation.page,
    matchedNode,
    readiness,
    cacheCandidate,
    warnings,
  };
}

export function buildPageGraphEvidence({
  dryRun,
  graphPath,
  mode,
  model,
  observation,
  source = {},
}) {
  const readiness = dryRun.readiness;
  const cacheCandidate = dryRun.cacheCandidate;

  return {
    schemaVersion: 1,
    status: deriveEvidenceStatus(readiness, cacheCandidate),
    mode: mode ?? 'unknown',
    observationId: observation.observationId,
    capturedAt: observation.capturedAt,
    platform: observation.platform,
    envId: observation.envId,
    shop: {
      shopId: observation.shop?.shopId,
    },
    page: {
      pageKey: observation.page?.pageKey,
      title: observation.page?.title,
      urlPath: getUrlPath(observation.page?.url),
    },
    graph: {
      graphPath: graphPath ?? null,
      matchedNodeId: dryRun.matchedNode.nodeId,
      matchConfidence: dryRun.matchedNode.confidence,
      routeNodeId: readiness.routeNodeId,
      routeReached: readiness.routeReached,
      sourceReady: readiness.sourceReady,
      graphVerified: readiness.graphVerified,
      missingSourceLandmarks: readiness.missingSourceLandmarks,
    },
    cache: cacheCandidate
      ? {
          cacheKey: cacheCandidate.cacheKey,
          cacheType: cacheCandidate.cacheType,
          pageKey: cacheCandidate.pageKey,
          metrics: cacheCandidate.payload?.questionReadyMetrics ?? {},
          tabCounts: cacheCandidate.payload?.tabCounts ?? {},
          visibleRowCount: cacheCandidate.payload?.visibleRowCount,
        }
      : null,
    failure: readiness.readinessFailure,
    source: {
      kind: source.kind ?? 'page_graph_preflight',
      nativeTools: observation.source?.nativeTools ?? [],
      toolCallIds: observation.source?.toolCallIds ?? [],
      model: model?.model ?? null,
      provider: model?.provider ?? null,
      warning: model?.warning ?? null,
    },
    redaction: observation.redaction,
    warnings: dryRun.warnings,
  };
}

export function buildCacheCandidate(observation, matchedNode) {
  if (isMatchedDomain(matchedNode, 'product.manage')) {
    return buildSummaryCacheRecord(observation, matchedNode);
  }
  if (isMatchedDomain(matchedNode, 'order.manage')) {
    return buildOrderSummaryCacheRecord(observation, matchedNode);
  }
  if (isMatchedDomain(matchedNode, 'logistics.manage')) {
    return buildLogisticsSummaryCacheRecord(observation, matchedNode);
  }
  return null;
}

function findGraphNode(graph, nodeId) {
  if (typeof nodeId !== 'string') {
    return null;
  }
  return graph.nodes?.find((candidate) => candidate.nodeId === nodeId) ?? null;
}

function findRouteMatchedNode(observation, graph) {
  return (
    graph.nodes?.find((candidate) => {
      const evidence = getRouteEvidence(observation, candidate);
      return (
        evidence.urlMatches &&
        (evidence.titleMatches || getSourceEvidence(observation, candidate).ready)
      );
    }) ?? null
  );
}

function getRouteEvidence(observation, node) {
  const url = observation.page?.url ?? '';
  const title = observation.page?.title ?? '';
  const urlPatterns = node.match?.urlPatterns ?? [];
  const titleHints = node.match?.titleHints ?? [];

  return {
    matchedTitleHints: titleHints.filter((hint) => title.includes(hint)),
    matchedUrlPatterns: urlPatterns.filter((pattern) => url.includes(pattern)),
    titleMatches: titleHints.length === 0 || titleHints.some((hint) => title.includes(hint)),
    urlMatches: urlPatterns.length === 0 || urlPatterns.some((pattern) => url.includes(pattern)),
  };
}

function getSourceEvidence(observation, node) {
  const landmarks = getLandmarkTexts(observation);
  return getSourceEvidenceFromTexts(landmarks, node.match);
}

function getSourceEvidenceFromTexts(landmarks, match) {
  const groups = getLandmarkGroups(match);
  const results = groups.map((expectedLandmarks, index) => {
    const missingLandmarks = expectedLandmarks.filter(
      (expected) => !landmarks.some((actual) => actual.includes(expected.toLowerCase())),
    );
    return {
      expectedLandmarks,
      index,
      missingLandmarks,
      ready: missingLandmarks.length === 0,
    };
  });
  const best =
    results.find((result) => result.ready) ??
    results.sort((left, right) => left.missingLandmarks.length - right.missingLandmarks.length)[0];

  return {
    expectedLandmarks: best?.expectedLandmarks ?? [],
    matchedGroupIndex: best?.ready ? best.index : null,
    missingLandmarks: best?.missingLandmarks ?? [],
    ready: best?.ready === true,
  };
}

function getLandmarkGroups(match = {}) {
  if (Array.isArray(match.landmarkGroups) && match.landmarkGroups.length > 0) {
    return match.landmarkGroups.filter((group) => Array.isArray(group));
  }
  if (Array.isArray(match.sourceLandmarks) && match.sourceLandmarks.length > 0) {
    return [match.sourceLandmarks];
  }
  if (Array.isArray(match.landmarks)) {
    return [match.landmarks];
  }
  return [[]];
}

function classifyReadinessFailure({ graphVerified, matchedNode, routeReached, sourceReady }) {
  if (sourceReady) {
    return null;
  }
  if (routeReached && !sourceReady) {
    return {
      layer: 'page/context',
      code: 'source_not_ready',
      message: 'The expected route was reached, but source landmarks were not observed.',
      recoveryHint: 'wait, take_snapshot, search_dom, refresh',
    };
  }
  if (!graphVerified || matchedNode.nodeId === null) {
    return {
      layer: 'page/context',
      code: 'page_graph_node_not_matched',
      message: 'The observation did not match a PageGraph node.',
      recoveryHint: 'take_snapshot, search_dom, go_back',
    };
  }
  return {
    layer: 'page/context',
    code: 'source_readiness_failed',
    message: 'The observation matched a PageGraph node but was not source-ready.',
    recoveryHint: 'take_snapshot, search_dom',
  };
}

function deriveEvidenceStatus(readiness, cacheCandidate) {
  if (readiness.sourceReady && readiness.graphVerified && cacheCandidate) {
    return 'verified';
  }
  if (readiness.routeReached && !readiness.sourceReady) {
    return 'source_not_ready';
  }
  if (readiness.matchedNode.nodeId === null) {
    return 'unmatched';
  }
  return 'not_verified';
}

function getUrlPath(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

function edgeUrlSatisfied(observation, edge) {
  return (
    typeof edge.waitFor?.urlPattern !== 'string' ||
    observation.page.url.includes(edge.waitFor.urlPattern)
  );
}

function extractTabCounts(observation) {
  const tabCounts = {};

  for (const landmark of observation.landmarks ?? []) {
    if (typeof landmark.text !== 'string' || !isTabCountLandmark(landmark)) {
      continue;
    }

    const match =
      /^([\p{L}\p{N}_ -]+)\s+(\d+)$/iu.exec(landmark.text) ??
      /^([\p{L}\p{N}_ -]+)\((\d+)\)$/iu.exec(landmark.text);
    if (match?.[1] && match[2]) {
      tabCounts[normalizeTabKey(match[1])] = Number(match[2]);
    }
  }

  return tabCounts;
}

function isTabCountLandmark(landmark) {
  if (['button', 'link', 'tab'].includes(landmark.kind)) {
    return true;
  }
  const match = /^([\p{L}\p{N}_ -]+)\((\d+)\)$/iu.exec(landmark.text);
  return match?.[1] ? KNOWN_COUNT_LABELS.has(normalizeTabKey(match[1])) : false;
}

function getPlatformId(observation) {
  return typeof observation.platform === 'string' && observation.platform.trim().length > 0
    ? observation.platform.trim()
    : 'unknown';
}

function getShopId(observation) {
  return typeof observation.shop?.shopId === 'string' && observation.shop.shopId.trim().length > 0
    ? observation.shop.shopId.trim()
    : 'shop-unknown';
}

function isMatchedDomain(matchedNode, domain) {
  return typeof matchedNode.nodeId === 'string' && matchedNode.nodeId.endsWith(`.${domain}`);
}

function normalizeTabKey(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

const KNOWN_COUNT_LABELS = new Set(
  [
    '全部',
    '全部订单',
    '全部包裹',
    '在售中',
    '已售罄',
    '发布中',
    '草稿箱',
    '已删除商品',
    '待付款',
    '待发货',
    '待收货',
    '退款/售后',
    '发货包裹',
    '退货包裹',
    '多包裹订单',
    '换货/补发包裹',
  ].map(normalizeTabKey),
);

function pickCount(tabCounts, keys) {
  for (const key of keys) {
    const value = tabCounts[normalizeTabKey(key)];
    if (Number.isInteger(value)) {
      return value;
    }
  }
  const fallback = Object.values(tabCounts).find((value) => Number.isInteger(value));
  return fallback;
}

function summarizeOrderStatuses(rows) {
  return summarizeStatusFamilies(rows);
}

function summarizeStatusFamilies(rows) {
  const statusCounts = {};
  const visibleUnclassified = [];

  for (const row of rows) {
    const statusFamily =
      typeof row.statusFamily === 'string' && row.statusFamily.trim().length > 0
        ? row.statusFamily.trim()
        : 'visible_unclassified';
    statusCounts[statusFamily] = (statusCounts[statusFamily] ?? 0) + 1;

    if (statusFamily === 'visible_unclassified' && typeof row.statusRaw === 'string') {
      visibleUnclassified.push(row.statusRaw);
    }
  }

  return {
    statusCounts,
    visibleUnclassified,
  };
}

function findCacheByDomain(cacheRecords, domain) {
  return (
    cacheRecords.find((record) => {
      const nodeId = record.payload?.matchedNodeId;
      return typeof nodeId === 'string' && nodeId.endsWith(`.${domain}`);
    }) ?? null
  );
}

function maxIso(values) {
  return values.reduce((max, value) => (Date.parse(value) > Date.parse(max) ? value : max));
}

function minIso(values) {
  return values.reduce((min, value) => (Date.parse(value) < Date.parse(min) ? value : min));
}

function uniqueValues(values) {
  return [...new Set(values.filter((value) => typeof value === 'string' && value.length > 0))];
}

function getLandmarkTexts(observation) {
  return (observation.landmarks ?? [])
    .map((landmark) => landmark.text)
    .filter((text) => typeof text === 'string')
    .map((text) => text.toLowerCase());
}
