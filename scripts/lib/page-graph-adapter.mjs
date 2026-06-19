import { randomUUID } from 'node:crypto';
import { deriveObservation } from './page-graph-runtime.mjs';

const DEFAULT_REDACTION = {
  maskedKinds: ['order_id', 'price', 'custom'],
  policyId: 'runtime-adapter-redaction-v1',
  status: 'applied',
};

export function createObservationFromBrowserOSResults({
  activePageResult,
  context = {},
  edgeExtraction,
  snapshotResult,
}) {
  const rawResult = createRawBrowserOSResult({
    activePageResult,
    context,
    edgeExtraction,
    snapshotResult,
  });
  return deriveObservation(rawResult);
}

export function createRawBrowserOSResult({
  activePageResult,
  context = {},
  edgeExtraction,
  snapshotResult,
}) {
  const page = normalizeActivePage(activePageResult);
  const snapshot = normalizeSnapshot(snapshotResult);
  const capturedAt = context.capturedAt ?? new Date().toISOString();
  const pageKey = context.pageKey ?? inferPageKey(page);
  const redaction = context.redaction ?? DEFAULT_REDACTION;
  const sanitizedSnapshot = sanitizeSnapshotForExtraction(snapshot, redaction);
  const ruleExtraction = extractSnapshotFacts(sanitizedSnapshot, pageKey);
  const mergedExtraction = mergeEdgeExtraction(ruleExtraction, edgeExtraction);

  return {
    schemaVersion: 1,
    runId: context.runId ?? `run-page-graph-preflight-${capturedAt}`,
    taskId: context.taskId ?? 'task-page-graph-preflight',
    observationId: context.observationId ?? `obs-${randomUUID()}`,
    capturedAt,
    platform: context.platform ?? inferPlatform(page.url),
    envId: context.envId ?? 'env-preflight',
    shop: {
      displayName: context.shopDisplayName ?? 'Preflight Shop',
      shopId: context.shopId ?? 'shop-preflight',
      accountId: context.accountId ?? 'acct-preflight',
      region: context.region ?? 'unknown',
    },
    toolResults: {
      get_active_page: {
        toolCallId: context.activePageToolCallId ?? 'tool-call-active-page-preflight',
        nativeTool: activePageResult?.nativeTool ?? 'get_active_page',
        structuredContent: {
          page,
        },
      },
      take_snapshot: {
        toolCallId: context.snapshotToolCallId ?? 'tool-call-snapshot-preflight',
        nativeTool: snapshotResult?.nativeTool ?? 'take_snapshot',
        structuredContent: {
          snapshot,
        },
      },
    },
    derived: {
      pageKey,
      landmarks: mergedExtraction.landmarks,
      tables: mergedExtraction.tables,
    },
    redaction,
    metrics: {
      snapshotTokenEstimate:
        context.snapshotTokenEstimate ??
        estimateTokens(`${snapshot.text}\n${snapshot.lines.join('\n')}`),
    },
  };
}

function sanitizeSnapshotForExtraction(snapshot, redaction) {
  if (redaction?.status !== 'applied') {
    return snapshot;
  }

  return {
    ...snapshot,
    text: sanitizeSnapshotText(snapshot.text, redaction.maskedKinds),
    lines: snapshot.lines.map((line) => sanitizeSnapshotText(line, redaction.maskedKinds)),
  };
}

function sanitizeSnapshotText(text, maskedKinds = []) {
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

export function normalizeActivePage(activePageResult) {
  const structured =
    activePageResult?.structuredContent ?? activePageResult?.raw?.structuredContent;
  const page = structured?.page ?? activePageResult?.page ?? activePageResult;
  if (!page || typeof page !== 'object') {
    throw new Error('BrowserOS get_active_page result did not include a page object');
  }

  return {
    pageId: page.pageId ?? page.id ?? page.page ?? 'unknown',
    url: String(page.url ?? ''),
    title: String(page.title ?? ''),
    isLoading: page.isLoading === true || page.readyState === 'loading',
  };
}

export function normalizeSnapshot(snapshotResult) {
  const structured = snapshotResult?.structuredContent ?? snapshotResult?.raw?.structuredContent;
  const snapshot = structured?.snapshot ?? snapshotResult?.snapshot ?? snapshotResult;
  if (typeof snapshot === 'string') {
    return normalizeSnapshotText(snapshot);
  }
  if (!snapshot || typeof snapshot !== 'object') {
    throw new Error('BrowserOS take_snapshot result did not include a snapshot object');
  }

  const text = String(snapshot.text ?? snapshot.markdown ?? snapshot.content ?? '');
  const lines = Array.isArray(snapshot.lines)
    ? snapshot.lines.map((line) => String(line))
    : splitSnapshotLines(text);

  return {
    text,
    lines,
    truncated: snapshot.truncated === true,
  };
}

function normalizeSnapshotText(text) {
  return {
    text,
    lines: splitSnapshotLines(text),
    truncated: false,
  };
}

function splitSnapshotLines(text) {
  return String(text)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function extractSnapshotFacts(snapshot, pageKey = 'unknown') {
  const landmarks = [];
  const columns = [];
  const rows = [];

  for (const line of snapshot.lines ?? []) {
    const parsed = parseSnapshotLine(line);
    if (!parsed) {
      continue;
    }

    if (parsed.kind === 'row') {
      rows.push(parseRow(parsed.text, pageKey));
      continue;
    }

    if (parsed.kind === 'column') {
      columns.push(parsed.text);
    }

    landmarks.push({
      confidence: 1,
      kind: normalizeLandmarkKind(parsed.kind),
      text: parsed.text,
    });
  }

  return {
    landmarks: dedupeLandmarks(landmarks),
    tables:
      rows.length === 0
        ? []
        : [
            {
              columns,
              extractionMethod: 'snapshot',
              rowCount: rows.length,
              rows,
              tableId: `${pageKey}_visible_rows`,
            },
          ],
  };
}

export function inferPageKey(page) {
  const url = page.url ?? '';
  const title = page.title ?? '';
  if (
    url.includes('/product/manage') ||
    url.includes('/goods/list') ||
    url.includes('/goods/goods_list') ||
    title.includes('Product Manage') ||
    title.includes('商品管理') ||
    title.includes('商品列表')
  ) {
    return 'product_manage';
  }
  if (
    url.includes('/product/edit') ||
    url.includes('/goods/edit') ||
    url.includes('/goods/goods_add') ||
    title.includes('Edit Product') ||
    title.includes('编辑商品')
  ) {
    return 'product_edit';
  }
  if (url.includes('/goods/category') || title.includes('发布新商品')) {
    return 'product_category_select';
  }
  if (
    url.includes('/order/manage') ||
    url.includes('/order/list') ||
    url.includes('/orders/list') ||
    title.includes('Order Manage') ||
    title.includes('订单管理')
  ) {
    return 'order_manage';
  }
  if (
    url.includes('/logistics/manage') ||
    url.includes('/shipping/list') ||
    url.includes('/express/package') ||
    title.includes('Logistics Manage') ||
    title.includes('物流管理') ||
    title.includes('包裹中心')
  ) {
    return 'logistics_manage';
  }
  return 'unknown';
}

function mergeEdgeExtraction(ruleExtraction, edgeExtraction) {
  if (!edgeExtraction || typeof edgeExtraction !== 'object') {
    return ruleExtraction;
  }

  const modelLandmarks = Array.isArray(edgeExtraction.landmarks)
    ? edgeExtraction.landmarks
        .filter((landmark) => typeof landmark?.text === 'string')
        .map((landmark) => ({
          confidence: Number.isFinite(landmark.confidence) ? landmark.confidence : 0.7,
          kind: normalizeLandmarkKind(landmark.kind),
          text: landmark.text,
        }))
    : [];

  return {
    landmarks: dedupeLandmarks([...ruleExtraction.landmarks, ...modelLandmarks]),
    tables: ruleExtraction.tables,
  };
}

function parseSnapshotLine(line) {
  const match = /^\s*(?:-\s*)?\[\d+\]\s+([a-z_ -]+)\s+"(.+)"(?:\s+\(.+\))?$/i.exec(line.trim());
  if (!match) {
    return null;
  }

  return {
    kind: match[1].trim().toLowerCase(),
    text: match[2],
  };
}

function normalizeLandmarkKind(kind) {
  const normalized = typeof kind === 'string' ? kind.toLowerCase().replaceAll('-', '_') : 'other';
  if (normalized === 'columnheader') {
    return 'column';
  }
  if (
    [
      'heading',
      'tab',
      'button',
      'textbox',
      'table',
      'column',
      'toast',
      'dialog',
      'link',
      'text',
    ].includes(normalized)
  ) {
    return normalized;
  }
  return 'other';
}

function parseRow(text, pageKey) {
  if (pageKey === 'product_manage') {
    return {
      rawText: text,
    };
  }

  if (pageKey === 'order_manage') {
    const statusRaw = extractStatus(text);
    return {
      orderId: 'ORDER_ID_MASKED',
      statusFamily: classifyStatus(statusRaw, {
        cancelled: 'cancelled',
        completed: 'completed',
        'pending shipment': 'pending_shipment',
      }),
      statusRaw,
    };
  }

  if (pageKey === 'logistics_manage') {
    const statusRaw = extractStatus(text);
    return {
      orderId: 'ORDER_ID_MASKED',
      packageId: 'PACKAGE_ID_MASKED',
      statusFamily: classifyStatus(statusRaw, {
        cancelled: 'cancelled',
        delivered: 'delivered',
        'delivery failed': 'delivery_failed',
      }),
      statusRaw,
      trackingNumber: 'TRACKING_NUMBER_MASKED',
    };
  }

  return {
    rawText: text,
  };
}

function extractStatus(text) {
  const match = /\bstatus\s+(.+?)(?:\s+amount\b|\s+carrier\b|\s+order\b|$)/i.exec(text);
  return match?.[1]?.trim().toLowerCase() ?? 'visible unclassified';
}

function classifyStatus(statusRaw, known) {
  return known[statusRaw] ?? 'visible_unclassified';
}

function dedupeLandmarks(landmarks) {
  const seen = new Set();
  const output = [];
  for (const landmark of landmarks) {
    const key = `${landmark.kind}:${landmark.text.toLowerCase()}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    output.push(landmark);
  }
  return output;
}

function estimateTokens(text) {
  return Math.ceil(String(text).length / 4);
}

function inferPlatform(url) {
  if (url.includes('tiktokshop') || url.includes('tiktok')) {
    return 'tk';
  }
  if (url.includes('pinduoduo') || url.includes('yangkeduo') || url.includes('/pdd/')) {
    return 'pdd';
  }
  return 'unknown';
}
