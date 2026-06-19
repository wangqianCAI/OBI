import { readFile } from 'node:fs/promises';

const MAX_DOM_AFFORDANCES = 250;
const MAX_TEXT_LENGTH = 80;
const MAX_RAW_HTML_LENGTH = 2_000_000;
const MAX_SEMANTIC_HINTS = 12;
const INTERACTIVE_TAG_RE =
  /<(a|button|summary|select)\b[^>]*>[\s\S]*?<\/\1>|<(input)\b[^>]*>|<([a-z][\w:-]*)\b(?=[^>]*\brole\s*=\s*["']?(?:button|link|tab|menuitem|option)["']?)[^>]*>[\s\S]*?<\/\3>/giu;
const SEMANTIC_HINT_PATTERNS = [
  ['sidebar', /\b(side[-_ ]?nav|sidenav|side[-_ ]?bar|sidebar|aside)\b/iu],
  ['nav', /\b(nav|navigation|navbar|breadcrumb|menu[-_ ]?item)\b/iu],
  ['header', /\b(header|topbar|top[-_ ]?nav)\b/iu],
  ['main', /\b(main|content|container|workspace|page[-_ ]?body)\b/iu],
  ['modal', /\b(modal|dialog|popover|overlay)\b/iu],
  ['drawer', /\b(drawer|sheet|slide[-_ ]?panel)\b/iu],
  ['dropdown', /\b(dropdown|select[-_ ]?menu|popup[-_ ]?menu)\b/iu],
  ['menu', /\b(menu|submenu|menuitem)\b/iu],
  ['tab', /\b(tab|tabs|tablist|tabpanel)\b/iu],
  ['table', /\b(table|grid|tbody|thead|row|cell)\b/iu],
  ['form', /\b(form|field|input|textarea|select|checkbox|radio|switch)\b/iu],
  ['filter', /\b(filter|search|query|condition)\b|筛选|搜索|查询|条件/iu],
  ['sort', /\b(sort|order[-_ ]?by)\b|排序/iu],
  ['pagination', /\b(pagination|pager|page[-_ ]?num|next[-_ ]?page|prev[-_ ]?page)\b|分页|下一页|上一页/iu],
  ['toolbar', /\b(toolbar|actions?|operation|batch)\b/iu],
  ['category', /\b(category|cate|cat[-_ ]?tree|tree)\b|类目|分类/iu],
  ['picker', /\b(picker|cascader|selector|option)\b|选择器|选择|选项/iu],
  ['current', /\b(current|active)\b/iu],
  ['selected', /\b(selected|checked)\b/iu],
  ['disabled', /\b(disabled|readonly|is[-_ ]?disabled)\b/iu],
  ['danger', /\b(danger|delete|remove|destructive)\b/iu],
  ['primary', /\b(primary|main[-_ ]?action)\b/iu],
];

export async function extractDomAffordancesFromGetDomResult(getDomResult, options = {}) {
  const path = extractDomPath(getDomResult);
  if (!path) {
    return [];
  }
  try {
    const html = await readFile(path, 'utf8');
    return extractDomAffordancesFromHtml(html, options);
  } catch {
    return [];
  }
}

export function extractDomAffordancesFromHtml(html, options = {}) {
  const value = String(html ?? '').slice(0, options.maxRawHtmlLength ?? MAX_RAW_HTML_LENGTH);
  const output = [];
  for (const match of value.matchAll(INTERACTIVE_TAG_RE)) {
    if (output.length >= (options.maxAffordances ?? MAX_DOM_AFFORDANCES)) {
      break;
    }
    const fullTag = match[0];
    const tag = String(match[1] ?? match[2] ?? match[3] ?? '').toLowerCase();
    const attrText = extractOpeningTagAttributes(fullTag);
    const attrs = parseHtmlAttributes(attrText);
    const text = compactDomText(extractVisibleText(fullTag, attrs), MAX_TEXT_LENGTH);
    if (!shouldKeepDomAffordance({ attrs, tag, text })) {
      continue;
    }
    const beforeHtml = value.slice(Math.max(0, match.index - 4000), match.index);
    const semanticHints = extractSemanticHints({ attrs, beforeHtml, tag, text });
    const region = inferDomRegion(beforeHtml, attrs, semanticHints);
    const entry = removeNullish({
      index: output.length,
      tag,
      text,
      href: normalizeHref(attrs.href),
      target: attrs.target ?? null,
      role: attrs.role ?? null,
      type: attrs.type ?? null,
      id: attrs.id ?? null,
      dataTestId: attrs['data-testid'] ?? attrs['data-test-id'] ?? null,
      ariaCurrent: attrs['aria-current'] ?? null,
      ariaDisabled: attrs['aria-disabled'] ?? null,
      ariaExpanded: attrs['aria-expanded'] ?? null,
      ariaSelected: attrs['aria-selected'] ?? null,
      disabled: hasBooleanAttribute(attrText, 'disabled') || attrs.disabled === 'true',
      region,
      semanticHints: semanticHints.length > 0 ? semanticHints : null,
      prediction: inferDomPrediction({ attrs, region, tag }),
    });
    output.push(entry);
  }
  return output;
}

export function attachDomEvidenceToObservation(observation, domAffordances) {
  const compactAffordances = Array.isArray(domAffordances) ? domAffordances : [];
  return {
    ...observation,
    domAffordances: compactAffordances,
    source: {
      ...(observation.source ?? {}),
      domAffordanceCount: compactAffordances.length,
    },
  };
}

export function attachDomEvidenceToElements(elements, observation) {
  const affordances = Array.isArray(observation?.domAffordances) ? observation.domAffordances : [];
  if (affordances.length === 0) {
    return elements;
  }
  const queuesByText = new Map();
  for (const affordance of affordances) {
    const key = normalizeDomText(affordance.text);
    if (!key) {
      continue;
    }
    if (!queuesByText.has(key)) {
      queuesByText.set(key, []);
    }
    queuesByText.get(key).push(affordance);
  }
  return elements.map((element) => {
    const key = normalizeDomText(element.text);
    const exact = queuesByText.get(key);
    const dom = exact?.shift() ?? findLooseDomEvidence(element, affordances);
    if (!dom) {
      return element;
    }
    return {
      ...element,
      dom: summarizeDomEvidence(dom),
    };
  });
}

export function summarizeDomEvidence(dom) {
  if (!dom || typeof dom !== 'object') {
    return null;
  }
  return removeNullish({
    ariaCurrent: dom.ariaCurrent ?? null,
    ariaDisabled: dom.ariaDisabled ?? null,
    ariaExpanded: dom.ariaExpanded ?? null,
    ariaSelected: dom.ariaSelected ?? null,
    dataTestId: dom.dataTestId ?? null,
    disabled: dom.disabled === true ? true : null,
    href: dom.href ?? null,
    id: dom.id ?? null,
    prediction: dom.prediction ?? null,
    region: dom.region ?? null,
    role: dom.role ?? null,
    semanticHints: normalizeSemanticHints(dom.semanticHints),
    tag: dom.tag ?? null,
    target: dom.target ?? null,
    type: dom.type ?? null,
  });
}

export function formatDomEvidenceForPrompt(dom) {
  const evidence = summarizeDomEvidence(dom);
  if (!evidence) {
    return '';
  }
  const parts = [];
  if (evidence.tag) {
    parts.push(`tag:${evidence.tag}`);
  }
  if (evidence.href) {
    parts.push(`href:${truncateDomPromptValue(evidence.href, 80)}`);
  }
  if (evidence.role) {
    parts.push(`role:${evidence.role}`);
  }
  if (evidence.region) {
    parts.push(`region:${evidence.region}`);
  }
  if (Array.isArray(evidence.semanticHints) && evidence.semanticHints.length > 0) {
    parts.push(`hints:${evidence.semanticHints.join(',')}`);
  }
  if (evidence.target) {
    parts.push(`target:${evidence.target}`);
  }
  if (evidence.type) {
    parts.push(`type:${evidence.type}`);
  }
  if (evidence.ariaExpanded !== undefined) {
    parts.push(`expanded:${evidence.ariaExpanded}`);
  }
  if (evidence.ariaSelected !== undefined) {
    parts.push(`selected:${evidence.ariaSelected}`);
  }
  if (evidence.ariaCurrent !== undefined) {
    parts.push(`current:${evidence.ariaCurrent}`);
  }
  if (evidence.disabled) {
    parts.push('disabled:true');
  }
  if (evidence.prediction) {
    parts.push(`predicts:${evidence.prediction}`);
  }
  return parts.length > 0 ? ` dom={${parts.join(' ')}}` : '';
}

export function summarizeDomAffordancesForTrace(domAffordances, maxEntries = 120) {
  return (Array.isArray(domAffordances) ? domAffordances : [])
    .slice(0, maxEntries)
    .map((entry) => ({
      ...summarizeDomEvidence(entry),
      index: entry.index,
      text: entry.text,
    }));
}

function extractDomPath(getDomResult) {
  const structured = getDomResult?.structuredContent ?? getDomResult?.raw?.structuredContent;
  const path =
    structured?.path ??
    getDomResult?.details?.path ??
    getDomResult?.path ??
    extractDomPathFromContent(getDomResult?.content);
  return typeof path === 'string' && path.length > 0 ? path : null;
}

function extractDomPathFromContent(content) {
  const text = Array.isArray(content)
    ? content.map((entry) => (entry?.type === 'text' ? entry.text : '')).join('\n')
    : String(content ?? '');
  const match = /\/tmp\/browseros-tool-output-[^\s]+\/[^\s]+\.html/u.exec(text);
  return match?.[0] ?? null;
}

function extractOpeningTagAttributes(tagHtml) {
  const match = /^<[\w:-]+\s*([^>]*)>/u.exec(String(tagHtml ?? '').trim());
  return match?.[1] ?? '';
}

function parseHtmlAttributes(attrText) {
  const attrs = {};
  const attrRe = /([:@\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
  for (const match of String(attrText ?? '').matchAll(attrRe)) {
    attrs[match[1].toLowerCase()] = decodeHtmlEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attrs;
}

function extractVisibleText(tagHtml, attrs) {
  const ariaLabel = attrs['aria-label'] ?? attrs.title ?? attrs.value ?? attrs.placeholder;
  const withoutScripts = String(tagHtml ?? '')
    .replace(/<script\b[\s\S]*?<\/script>/giu, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/giu, ' ');
  const inner = withoutScripts.replace(/^<[^>]+>/u, '').replace(/<\/[^>]+>$/u, '');
  const text = decodeHtmlEntities(inner.replace(/<[^>]+>/gu, ' '));
  return text.trim().length > 0 ? text : ariaLabel;
}

function compactDomText(text, maxLength) {
  return String(text ?? '')
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, maxLength);
}

function normalizeDomText(text) {
  return String(text ?? '')
    .replace(/\s+/gu, '')
    .trim()
    .toLowerCase();
}

function shouldKeepDomAffordance({ attrs, tag, text }) {
  if (tag === 'input') {
    const type = String(attrs.type ?? '').toLowerCase();
    return ['button', 'checkbox', 'radio', 'submit'].includes(type) && text.length > 0;
  }
  if (tag === 'a' && normalizeHref(attrs.href)) {
    return true;
  }
  if (text.length > 0) {
    return true;
  }
  return Boolean(attrs.role || attrs['aria-label'] || attrs['aria-expanded']);
}

function normalizeHref(href) {
  const value = String(href ?? '').trim();
  if (!value || value === 'javascript:;' || value === 'javascript:void(0)') {
    return null;
  }
  return decodeHtmlEntities(value);
}

function inferDomRegion(beforeHtml, attrs, semanticHints = []) {
  if (hasAnySemanticHint(semanticHints, ['modal', 'drawer'])) {
    return 'modal';
  }
  if (hasAnySemanticHint(semanticHints, ['sidebar', 'nav', 'header'])) {
    return 'shell';
  }
  if (
    hasAnySemanticHint(semanticHints, [
      'category',
      'filter',
      'form',
      'main',
      'pagination',
      'picker',
      'sort',
      'table',
      'tab',
      'toolbar',
    ])
  ) {
    return 'main';
  }
  const attrHaystack = `${attrs.id ?? ''} ${attrs.class ?? ''} ${attrs.role ?? ''}`.toLowerCase();
  const haystack = String(beforeHtml ?? '').slice(-4000).toLowerCase();
  if (/\b(modal|dialog|drawer|popover|overlay)\b/u.test(attrHaystack)) {
    return 'modal';
  }
  if (
    /\b(side-?nav|sidenav|sidebar|aside|menu|nav|header|topbar|navbar|breadcrumb)\b/u.test(
      attrHaystack,
    )
  ) {
    return 'shell';
  }
  if (
    /\b(table|tbody|thead|pagination|pager|filter|form|content|main|container)\b/u.test(
      attrHaystack,
    )
  ) {
    return 'main';
  }
  const shellIndex = lastAnyIndex(haystack, ['<nav', '<aside', '<header', 'side-nav', 'sidenav', 'sidebar', 'menu', 'navbar', 'breadcrumb']);
  const mainIndex = lastAnyIndex(haystack, ['<main', '<form', '<table', '<tbody', '<thead', 'content', 'main', 'container', 'pagination', 'pager', 'filter']);
  const modalIndex = lastAnyIndex(haystack, ['<dialog', 'modal', 'drawer', 'popover', 'overlay']);
  const bestIndex = Math.max(shellIndex, mainIndex, modalIndex);
  if (bestIndex < 0) {
    return 'unknown';
  }
  if (bestIndex === modalIndex) {
    return 'modal';
  }
  if (bestIndex === shellIndex) {
    return 'shell';
  }
  return 'main';
}

function extractSemanticHints({ attrs, beforeHtml, tag, text }) {
  const sources = [
    tag,
    text,
    attrs.id,
    attrs.class,
    attrs.role,
    attrs['data-testid'],
    attrs['data-test-id'],
    attrs['aria-label'],
    attrs.title,
  ];
  for (const context of extractOpenContextElements(beforeHtml).slice(-8)) {
    sources.push(
      context.tag,
      context.attrs.id,
      context.attrs.class,
      context.attrs.role,
      context.attrs['data-testid'],
      context.attrs['data-test-id'],
      context.attrs['aria-label'],
      context.attrs.title,
    );
  }
  if (attrs['aria-expanded'] !== undefined) {
    sources.push('expandable');
  }
  if (attrs['aria-selected'] === 'true') {
    sources.push('selected');
  }
  if (attrs['aria-current']) {
    sources.push('current');
  }
  if (attrs.disabled === 'true' || attrs['aria-disabled'] === 'true') {
    sources.push('disabled');
  }
  const haystack = sources
    .filter((value) => typeof value === 'string' && value.trim().length > 0)
    .join(' ')
    .replace(/[A-Z]+(?=[A-Z][a-z])/gu, ' $&')
    .replace(/([a-z])([A-Z])/gu, '$1 $2');
  const hints = [];
  for (const [hint, pattern] of SEMANTIC_HINT_PATTERNS) {
    if (pattern.test(haystack)) {
      hints.push(hint);
    }
    if (hints.length >= MAX_SEMANTIC_HINTS) {
      break;
    }
  }
  return hints;
}

function extractOpenContextElements(beforeHtml) {
  const stack = [];
  const tagRe = /<\/?([a-z][\w:-]*)([^>]*)>/giu;
  for (const match of String(beforeHtml ?? '').matchAll(tagRe)) {
    const fullTag = match[0];
    const tag = String(match[1] ?? '').toLowerCase();
    if (!tag || fullTag.startsWith('<!--')) {
      continue;
    }
    if (fullTag.startsWith('</')) {
      popOpenContextTag(stack, tag);
      continue;
    }
    if (fullTag.endsWith('/>') || isVoidHtmlTag(tag)) {
      continue;
    }
    stack.push({
      attrs: parseHtmlAttributes(match[2] ?? ''),
      tag,
    });
  }
  return stack;
}

function popOpenContextTag(stack, tag) {
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    if (stack[index].tag === tag) {
      stack.splice(index);
      return;
    }
  }
}

function isVoidHtmlTag(tag) {
  return /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/iu.test(
    tag,
  );
}

function hasAnySemanticHint(hints, values) {
  const set = new Set(normalizeSemanticHints(hints));
  return values.some((value) => set.has(value));
}

function normalizeSemanticHints(hints) {
  if (!Array.isArray(hints)) {
    return null;
  }
  const normalized = [];
  for (const hint of hints) {
    const value = String(hint ?? '')
      .trim()
      .toLowerCase();
    if (!value || normalized.includes(value)) {
      continue;
    }
    normalized.push(value);
    if (normalized.length >= MAX_SEMANTIC_HINTS) {
      break;
    }
  }
  return normalized.length > 0 ? normalized : null;
}

function lastAnyIndex(text, needles) {
  let best = -1;
  for (const needle of needles) {
    const index = String(text ?? '').lastIndexOf(needle);
    if (index > best) {
      best = index;
    }
  }
  return best;
}

function inferDomPrediction({ attrs, region, tag }) {
  if (
    attrs.disabled === 'true' ||
    attrs['aria-disabled'] === 'true' ||
    attrs['aria-current'] ||
    attrs['aria-selected'] === 'true'
  ) {
    return 'disabled_or_current';
  }
  const href = normalizeHref(attrs.href);
  if (href && tag === 'a') {
    if (attrs.target === '_blank' || /^https?:\/\//iu.test(href)) {
      return 'new_page_link';
    }
    if (href === '#') {
      return 'state_control';
    }
    return 'route_link';
  }
  if (region === 'modal') {
    return 'modal_control';
  }
  if (attrs.role === 'tab' || attrs['aria-expanded'] !== undefined || tag === 'summary') {
    return 'state_control';
  }
  return 'unknown_control';
}

function hasBooleanAttribute(attrText, name) {
  return new RegExp(`(?:^|\\s)${name}(?:\\s|=|$)`, 'iu').test(String(attrText ?? ''));
}

function decodeHtmlEntities(value) {
  return String(value ?? '')
    .replace(/&nbsp;/giu, ' ')
    .replace(/&amp;/giu, '&')
    .replace(/&lt;/giu, '<')
    .replace(/&gt;/giu, '>')
    .replace(/&quot;/giu, '"')
    .replace(/&#39;/giu, "'")
    .replace(/&#x([0-9a-f]+);/giu, (_match, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/gu, (_match, code) => String.fromCodePoint(Number.parseInt(code, 10)));
}

function truncateDomPromptValue(value, maxLength) {
  const text = String(value ?? '');
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1)}…`;
}

function removeNullish(value) {
  return Object.fromEntries(
    Object.entries(value).filter(([_key, entryValue]) => entryValue !== null && entryValue !== undefined),
  );
}

function findLooseDomEvidence(element, affordances) {
  const text = normalizeDomText(element.text);
  if (!text || text.length < 2) {
    return null;
  }
  return (
    affordances.find((entry) => {
      const candidateText = normalizeDomText(entry.text);
      return candidateText.length > 0 && (candidateText.includes(text) || text.includes(candidateText));
    }) ?? null
  );
}
