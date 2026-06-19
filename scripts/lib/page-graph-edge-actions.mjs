import {
  attachDomEvidenceToElements,
  summarizeDomEvidence,
} from './page-graph-dom-affordance.mjs';

const DEFAULT_SAFE_CLICK_KINDS = ['button', 'clickable', 'link', 'menuitem', 'tab', 'text'];
const KNOWN_CANDIDATE_ACTIONS = ['auto_explore', 'record_only', 'shadow', 'ignore'];
const KNOWN_CANDIDATE_RISKS = [
  'navigation_readonly',
  'navigation_sensitive_readonly',
  'high_risk_action',
  'unknown',
];
const KNOWN_TRANSITION_SCOPES = ['in_page', 'cross_page', 'modal', 'unknown'];
const MODEL_AUTO_EXPLORE_RISKS = new Set([
  'navigation_readonly',
  'navigation_sensitive_readonly',
]);

export function proposeSafeNavigationActions({
  intent,
  modelProposal,
  navigationPolicy,
  observation,
}) {
  const policy = normalizeNavigationPolicy(navigationPolicy);
  const elements = extractSnapshotElements(observation);
  const ruleProposals = proposeRuleBasedNavigationActions({
    elements,
    intent,
    observation,
    policy,
  });
  const modelProposals = proposeModelNavigationActions({
    elements,
    intent,
    modelProposal,
    observation,
    policy,
  });

  return dedupeProposals([...modelProposals, ...ruleProposals])
    .map((proposal) => ({
      ...proposal,
      policy: validateSafeNavigationProposal(proposal, navigationPolicy),
    }))
    .sort(compareProposals);
}

export function selectSafeNavigationAction(proposals) {
  return proposals.find((proposal) => proposal.policy.allowed) ?? null;
}

export function validateSafeNavigationProposal(proposal, navigationPolicy) {
  const policy = normalizeNavigationPolicy(navigationPolicy);
  const intentConfig = policy.safeNavigationIntents[proposal.intent];
  if (intentConfig === undefined) {
    return block('unsupported_intent', 'Only known read-only navigation intents are allowed.');
  }
  if (proposal.action !== 'click') {
    return block('unsupported_action', 'Only click proposals can be considered.');
  }
  if (proposal.risk !== 'navigation_readonly') {
    return block('unsupported_risk', 'Only read-only navigation proposals can be considered.');
  }
  if (!Number.isInteger(proposal.element) || proposal.element < 0) {
    return block('missing_element', 'Proposal must resolve to a BrowserOS snapshot element id.');
  }
  if (!policy.safeClickKinds.has(proposal.elementKind)) {
    return block(
      'unsafe_element_kind',
      'Only links, buttons, menuitems, tabs, or text are allowed.',
    );
  }
  if (isBlockedTargetText(proposal.targetText, policy, intentConfig.targetText)) {
    return block('blocked_target_text', 'Target text looks like a write or commercial action.');
  }
  if (!matchesAnyTextPattern(intentConfig.targetText, proposal.targetText)) {
    return block('target_text_not_allowed', 'Target text does not match the safe intent policy.');
  }
  if (proposal.expectedNodeId !== intentConfig.expectedNodeId) {
    return block(
      'unexpected_node',
      'Proposal expected node does not match the safe intent policy.',
    );
  }

  return {
    allowed: true,
    code: 'safe_navigation_allowed',
    reason: 'Read-only navigation proposal resolved to a safe snapshot element.',
  };
}

export function createClickArgsFromProposal(proposal, observation) {
  return removeUndefined({
    button: 'left',
    clickCount: 1,
    element: proposal.element,
    page: normalizePageId(observation.page?.pageId) ?? undefined,
  });
}

export function extractSnapshotElements(observation) {
  const lines = observation.snapshot?.lines ?? [];
  const elements = [];
  let snapshotSection = 'main';
  for (const [lineIndex, line] of lines.entries()) {
    const trimmedLine = String(line).trim();
    if (/^#\s*Cursor-interactive\b/iu.test(trimmedLine)) {
      snapshotSection = 'cursor_interactive';
      continue;
    }
    if (/^#/u.test(trimmedLine)) {
      snapshotSection = normalizeSnapshotSection(trimmedLine);
      continue;
    }
    const match = /^\s*(?:-\s*)?\[(\d+)\]\s+([a-z_ -]+)\s+"(.+?)"(?:\s+\((.+)\))?$/iu.exec(
      trimmedLine,
    );
    if (!match) {
      continue;
    }
    const element = Number(match[1]);
    if (!Number.isInteger(element)) {
      continue;
    }
    elements.push(
      removeUndefined({
        element,
        interactionHints: parseSnapshotInteractionHints(match[4]),
        kind: normalizeElementKind(match[2]),
        lineIndex,
        snapshotSection,
        text: match[3],
      }),
    );
  }
  return attachDomEvidenceToElements(elements, observation);
}

export function discoverNavigationCandidates({
  explorationProfile = 'focused',
  modelCandidate,
  modelGuided = false,
  navigationPolicy,
  observation,
}) {
  const policy = normalizeNavigationPolicy(navigationPolicy);
  const normalizedExplorationProfile = normalizeExplorationProfile(explorationProfile);
  const elements = extractSnapshotElements(observation);
  const overlayVisible = hasBlockingOverlaySignal(elements);
  const modelAvailable = modelGuided === true || hasModelNavigationCandidate(modelCandidate);
  const ruleCandidates = elements.map((element) =>
    createNavigationCandidate({
      classification: classifyNavigationElement(element, navigationPolicy, {
        explorationProfile: normalizedExplorationProfile,
        modelCandidateAvailable: hasNonEmptyModelNavigationCandidate(modelCandidate),
        modelAvailable,
        overlayVisible,
      }),
      element,
      observation,
      source: 'rule',
    }),
  );
  const modelCandidates = normalizeModelNavigationCandidates({
    elements,
    explorationProfile: normalizedExplorationProfile,
    modelCandidate,
    observation,
    policy,
  });
  if (modelAvailable) {
    return dedupeNavigationCandidates([
      ...modelCandidates,
      ...createHubRuleSeedCandidates({
        modelCandidates,
        observation,
        overlayVisible,
        ruleCandidates,
      }),
      ...createLocalStateRuleSeedCandidates({
        modelCandidates,
        observation,
        overlayVisible,
        ruleCandidates,
      }),
    ]).sort(compareNavigationCandidates);
  }

  return dedupeNavigationCandidates([...modelCandidates, ...ruleCandidates]).sort(
    compareNavigationCandidates,
  );
}

function createLocalStateRuleSeedCandidates({
  modelCandidates = [],
  observation,
  overlayVisible = false,
  ruleCandidates,
}) {
  if (overlayVisible) {
    return [];
  }
  const modelElementIds = new Set(
    modelCandidates
      .map((candidate) => candidate.element)
      .filter((element) => Number.isInteger(element)),
  );
  return ruleCandidates
    .filter(
      (candidate) =>
        candidate.source === 'rule' &&
        !modelElementIds.has(candidate.element) &&
        isLocalStateRuleSeedCandidate(candidate, observation),
    )
    .map((candidate) => {
      const categoryPicker = isLikelyCategoryPickerCandidate(candidate, observation);
      return {
        ...candidate,
        action: 'auto_explore',
        allowedToExplore: true,
        businessDomain:
          candidate.businessDomain === 'unknown' && categoryPicker
            ? 'product'
            : candidate.businessDomain,
        candidateClass: 'state_control',
        confidence: Math.max(candidate.confidence ?? 0, categoryPicker ? 0.76 : 0.68),
        expectedOutcome: categoryPicker
          ? 'same_page:category_level_change'
          : 'same_page:state_control_change',
        interactionCluster: categoryPicker
          ? {
              key: 'product_category_picker',
              samplingHint: 'sample',
              type: 'hierarchical_picker',
            }
          : undefined,
        intentHint:
          (candidate.intentHint === 'unknown' || candidate.intentHint === 'open_unknown_readonly') &&
          categoryPicker
            ? 'select_visible_category_option'
            : candidate.intentHint,
        reasons: [
          categoryPicker
            ? 'model-guided discovery missed a visible category picker option; local state seed preserves child-page coverage'
            : 'model-guided discovery missed a visible same-page state control; local state seed preserves child-page coverage',
          ...(candidate.reasons ?? []),
        ],
        risk: candidate.risk === 'unknown' ? 'navigation_readonly' : candidate.risk,
        transitionScope: 'in_page',
      };
    });
}

function createHubRuleSeedCandidates({
  modelCandidates = [],
  observation,
  overlayVisible = false,
  ruleCandidates,
}) {
  if (overlayVisible) {
    return [];
  }
  const urlPath = safeUrlPath(observation?.page?.url);
  const title = String(observation?.page?.title ?? '');
  if (!isLikelyHubPage({ title, urlPath })) {
    return [];
  }
  const modelElementIds = new Set(
    modelCandidates
      .map((candidate) => candidate.element)
      .filter((element) => Number.isInteger(element)),
  );
  return ruleCandidates
    .filter(
      (candidate) =>
        candidate.source === 'rule' &&
        !modelElementIds.has(candidate.element) &&
        candidate.action === 'shadow' &&
        ['navigation_readonly', 'navigation_sensitive_readonly'].includes(candidate.risk) &&
        candidate.confidence >= 0.5 &&
        candidate.intentHint !== 'unknown',
    )
    .map((candidate) => ({
      ...candidate,
      action: 'auto_explore',
      allowedToExplore: true,
      candidateClass:
        candidate.dom?.region === 'shell' || candidate.contentRegion === 'shell'
          ? 'shell_route'
          : 'main_route',
      confidence: Math.max(candidate.confidence ?? 0, 0.8),
      reasons: [
        'hub policy seed keeps safe global route coverage when model-guided discovery misses a sidebar or dashboard entry',
        ...(candidate.reasons ?? []),
      ],
      transitionScope: candidate.transitionScope === 'unknown' ? 'cross_page' : candidate.transitionScope,
    }));
}

export function classifyNavigationElement(element, navigationPolicy, options = {}) {
  const policy = normalizeNavigationPolicy(navigationPolicy);
  const explorationProfile = normalizeExplorationProfile(options.explorationProfile);
  const modelAvailable = options.modelAvailable === true;
  const modelCandidateAvailable = options.modelCandidateAvailable === true;
  const overlayVisible = options.overlayVisible === true;
  if (!policy.safeClickKinds.has(element.kind)) {
    return {
      action: 'ignore',
      allowedToExplore: false,
      businessDomain: 'unknown',
      confidence: 0.2,
      intentHint: 'unknown',
      reasons: [`element kind ${element.kind} is not a safe navigation kind`],
      risk: 'unknown',
      transitionScope: 'unknown',
    };
  }

  if (overlayVisible || isModalLikeElement(element)) {
    return {
      action: 'shadow',
      allowedToExplore: false,
      businessDomain: inferBusinessDomainFromText(element.text, policy),
      candidateClass: isModalLikeElement(element) ? 'modal_control' : 'low_value_shadow',
      confidence: 0.72,
      intentHint: 'dismiss_or_ignore_overlay',
      reasons: [
        overlayVisible
          ? 'an overlay is visible, so candidates are not explored until the page is recovered'
          : 'modal or drawer controls are treated as overlay recovery targets, not graph traversal targets',
      ],
      risk: 'navigation_readonly',
      transitionScope: isModalLikeElement(element) ? 'modal' : inferTransitionScopeFromElement(element),
    };
  }

  const readOnlyEntry = policy.readOnlyNavigationText.find((entry) =>
    matchesAnyTextPattern(entry.targetText, element.text),
  );
  const blockedReason = firstBlockedTargetReason(
    element.text,
    policy,
    readOnlyEntry?.targetText ?? [],
  );
  if (blockedReason) {
    return {
      action: 'record_only',
      allowedToExplore: false,
      businessDomain: inferBusinessDomainFromText(element.text, policy),
      confidence: 0.92,
      intentHint: inferIntentHintFromText(element.text, policy),
      reasons: [blockedReason],
      risk: 'high_risk_action',
      transitionScope: 'unknown',
    };
  }

  if (
    isUnstableContentNavigationText(element.text) &&
    !matchesExactAllowedTargetText(readOnlyEntry?.targetText ?? [], element.text)
  ) {
    return {
      action: 'shadow',
      allowedToExplore: false,
      businessDomain: inferBusinessDomainFromText(element.text, policy),
      confidence: 0.62,
      intentHint: inferIntentHintFromText(element.text, policy),
      reasons: [
        'visible text looks like a dynamic metric or generic content-card control, so it is recorded but not used as a stable route edge',
      ],
      risk: 'unknown',
      transitionScope: inferTransitionScopeFromElement(element),
    };
  }

  if (readOnlyEntry) {
    const allowRuleReadOnlyAutoExplore = !modelAvailable;
    return {
      action: allowRuleReadOnlyAutoExplore ? 'auto_explore' : 'shadow',
      allowedToExplore: allowRuleReadOnlyAutoExplore,
      businessDomain: readOnlyEntry.businessDomain,
      confidence: allowRuleReadOnlyAutoExplore
        ? readOnlyEntry.risk === 'navigation_sensitive_readonly'
          ? 0.76
          : 0.84
        : 0.5,
      intentHint: readOnlyEntry.intentHint,
      reasons: [
        allowRuleReadOnlyAutoExplore
          ? readOnlyEntry.risk === 'navigation_sensitive_readonly'
            ? 'read-only navigation candidate may expose sensitive financial data and requires redaction review'
            : 'visible text matches a read-only ecommerce navigation pattern'
          : 'model-guided discovery records known read-only navigation as shadow until the brain selects it for exploration',
      ],
      requiresRedaction: readOnlyEntry.requiresRedaction === true,
      risk: readOnlyEntry.risk,
      transitionScope: inferTransitionScopeFromElement(element),
    };
  }

  if (matchesAnyTextPattern(policy.detailNavigationText, element.text)) {
    const broad = explorationProfile === 'broad' && !modelAvailable;
    return {
      action: broad ? 'auto_explore' : 'shadow',
      allowedToExplore: broad,
      businessDomain: 'unknown',
      confidence: broad ? 0.58 : 0.62,
      intentHint: 'open_readonly_detail',
      reasons: [
        broad
          ? 'broad discovery can observe this detail-like clickable entry because it does not match a blocked boundary'
          : modelAvailable
            ? 'model-guided discovery records detail-like rule-only entries as shadow until the brain selects them for exploration'
            : 'detail-like navigation needs page context before automatic exploration',
      ],
      risk: 'navigation_readonly',
      transitionScope: inferTransitionScopeFromElement(element),
    };
  }

  if (explorationProfile === 'broad' && isBroadReadOnlyNavigationElement(element, policy)) {
    const businessDomain = inferBusinessDomainFromBroadText(element.text);
    const risk =
      businessDomain === 'settlement' ? 'navigation_sensitive_readonly' : 'navigation_readonly';
    const allowRuleBroadAutoExplore = !modelAvailable;
    return {
      action: allowRuleBroadAutoExplore ? 'auto_explore' : 'shadow',
      allowedToExplore: allowRuleBroadAutoExplore,
      businessDomain,
      confidence: allowRuleBroadAutoExplore ? (businessDomain === 'unknown' ? 0.52 : 0.6) : 0.42,
      intentHint: inferIntentHintFromBroadText(element.text, businessDomain),
      reasons: [
        allowRuleBroadAutoExplore
          ? 'broad discovery treats visible clickable entries as explorable unless they match a blocked write/action boundary'
          : 'model-guided discovery records broad rule-only clickable entries as shadow until the brain selects them for exploration',
      ],
      requiresRedaction: risk === 'navigation_sensitive_readonly',
      risk,
      transitionScope: inferTransitionScopeFromElement(element),
    };
  }

  return {
    action: 'shadow',
    allowedToExplore: false,
    businessDomain: 'unknown',
    confidence: 0.35,
    intentHint: 'unknown',
    reasons: ['navigation semantics are not known yet'],
    risk: 'unknown',
    transitionScope: inferTransitionScopeFromElement(element),
  };
}

function hasModelNavigationCandidate(modelCandidate) {
  return (
    Array.isArray(modelCandidate?.candidates) ||
    Array.isArray(modelCandidate?.navigationCandidates) ||
    Array.isArray(modelCandidate?.auto) ||
    Array.isArray(modelCandidate?.autoExplore) ||
    Array.isArray(modelCandidate?.recordOnly) ||
    Array.isArray(modelCandidate?.record_only) ||
    Array.isArray(modelCandidate?.shadow) ||
    Array.isArray(modelCandidate?.ignore) ||
    Array.isArray(modelCandidate?.selectedElementIds)
  );
}

function hasNonEmptyModelNavigationCandidate(modelCandidate) {
  return [
    modelCandidate?.candidates,
    modelCandidate?.navigationCandidates,
    modelCandidate?.auto,
    modelCandidate?.autoExplore,
    modelCandidate?.recordOnly,
    modelCandidate?.record_only,
    modelCandidate?.shadow,
    modelCandidate?.ignore,
    modelCandidate?.selectedElementIds,
  ].some((value) => Array.isArray(value) && value.length > 0);
}

function proposeRuleBasedNavigationActions({ elements, intent, observation, policy }) {
  const output = [];
  for (const [candidateIntent, config] of Object.entries(policy.safeNavigationIntents)) {
    if (intent && candidateIntent !== intent) {
      continue;
    }
    for (const element of elements) {
      if (
        !policy.safeClickKinds.has(element.kind) ||
        isBlockedTargetText(element.text, policy, config.targetText)
      ) {
        continue;
      }
      if (!matchesAnyTextPattern(config.targetText, element.text)) {
        continue;
      }
      output.push(
        createProposal({
          confidence: scoreRuleCandidate(element),
          element,
          expectedNodeId: config.expectedNodeId,
          intent: candidateIntent,
          observation,
          reason: `${config.label} from visible ${element.kind} text.`,
          source: 'rule',
        }),
      );
    }
  }
  return output;
}

function proposeModelNavigationActions({ elements, intent, modelProposal, observation, policy }) {
  const proposals = Array.isArray(modelProposal?.proposals)
    ? modelProposal.proposals
    : Array.isArray(modelProposal?.actions)
      ? modelProposal.actions
      : [];

  return proposals.flatMap((proposal) => {
    const proposalIntent = normalizeIntent(proposal.intent);
    const config = policy.safeNavigationIntents[proposalIntent];
    if (!config || (intent && proposalIntent !== intent)) {
      return [];
    }

    const element = resolveProposalElement({
      elements,
      policy,
      proposal,
      targetText: config.targetText,
    });
    if (element === null) {
      return [];
    }

    return [
      createProposal({
        confidence: clampConfidence(proposal.confidence),
        element,
        expectedNodeId: config.expectedNodeId,
        intent: proposalIntent,
        observation,
        reason:
          typeof proposal.reason === 'string' && proposal.reason.trim().length > 0
            ? proposal.reason.trim()
            : 'Local edge model proposed a safe navigation target.',
        source: 'edge-model',
      }),
    ];
  });
}

function createProposal({
  confidence,
  element,
  expectedNodeId,
  intent,
  observation,
  reason,
  source,
}) {
  return {
    action: 'click',
    args: {
      button: 'left',
      clickCount: 1,
      element: element.element,
      page: observation.page.pageId,
    },
    confidence,
    element: element.element,
    elementKind: element.kind,
    expectedNodeId,
    intent,
    reason,
    risk: 'navigation_readonly',
    source,
    targetText: element.text,
  };
}

function resolveProposalElement({ elements, policy, proposal, targetText: allowedTargetText }) {
  if (Number.isInteger(proposal.element)) {
    const exact = elements.find((element) => element.element === proposal.element);
    if (exact) {
      return exact;
    }
  }

  const targetText = typeof proposal.targetText === 'string' ? proposal.targetText.trim() : '';
  if (targetText.length > 0) {
    const exactText = elements.find((element) => element.text === targetText);
    if (exactText) {
      return exactText;
    }
    const containsText = elements.find(
      (element) => element.text.includes(targetText) || targetText.includes(element.text),
    );
    if (containsText) {
      return containsText;
    }
  }

  return (
    elements.find(
      (element) =>
        policy.safeClickKinds.has(element.kind) &&
        !isBlockedTargetText(element.text, policy, allowedTargetText) &&
        matchesAnyTextPattern(allowedTargetText, element.text),
    ) ?? null
  );
}

function dedupeProposals(proposals) {
  const seen = new Set();
  const output = [];
  for (const proposal of proposals) {
    const key = `${proposal.intent}:${proposal.element}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    output.push(proposal);
  }
  return output;
}

function compareProposals(left, right) {
  if (left.policy.allowed !== right.policy.allowed) {
    return left.policy.allowed ? -1 : 1;
  }
  if (left.confidence !== right.confidence) {
    return right.confidence - left.confidence;
  }
  return left.element - right.element;
}

function scoreRuleCandidate(element) {
  if (element.kind === 'link' || element.kind === 'button') {
    return 0.82;
  }
  if (element.kind === 'tab' || element.kind === 'menuitem') {
    return 0.78;
  }
  return 0.68;
}

function clampConfidence(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return 0.7;
  }
  return Math.max(0, Math.min(1, number));
}

function normalizeIntent(intent) {
  return typeof intent === 'string' ? intent.trim().toLowerCase() : '';
}

function normalizeElementKind(kind) {
  const normalized = String(kind).trim().toLowerCase().replaceAll('-', '_');
  if (normalized === 'columnheader') {
    return 'column';
  }
  return normalized;
}

function normalizeSnapshotSection(line) {
  const value = String(line ?? '').trim().replace(/^#+\s*/u, '').toLowerCase();
  if (value.includes('cursor-interactive')) {
    return 'cursor_interactive';
  }
  return value.replace(/[^a-z0-9]+/giu, '_').replace(/^_+|_+$/gu, '') || 'main';
}

function parseSnapshotInteractionHints(value) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return undefined;
  }
  const hints = value
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
  return hints.length > 0 ? hints : undefined;
}

function isBlockedTargetText(text, policy, allowedTargetText = []) {
  return firstBlockedTargetReason(text, policy, allowedTargetText) !== null;
}

function firstBlockedTargetReason(text, policy, allowedTargetText = []) {
  if (matchesExactAllowedTargetText(allowedTargetText, text)) {
    return null;
  }
  const matched = matchesAnyTextPattern(policy.blockedTargetText, text);
  return matched
    ? 'target text looks like a write, export, payment, auth, or commercial action'
    : null;
}

function matchesExactAllowedTargetText(patterns, text) {
  const target = String(text ?? '').trim();
  return patterns.some((pattern) => typeof pattern === 'string' && pattern.trim() === target);
}

function block(code, reason) {
  return {
    allowed: false,
    code,
    reason,
  };
}

function createNavigationCandidate({ classification, element, observation, source }) {
  const urlPath = safeUrlPath(observation.page?.url);
  const transitionScope = refineTransitionScopeFromHref({
    currentUrlPath: urlPath,
    element,
    proposedScope: classification.transitionScope ?? 'unknown',
  });
  return {
    action: classification.action,
    allowedToExplore: classification.allowedToExplore,
    businessDomain: classification.businessDomain,
    candidateClass: classification.candidateClass ?? null,
    confidence: classification.confidence,
    element: element.element,
    elementKind: element.kind,
    expectedOutcome: classification.expectedOutcome ?? null,
    interactionCluster: classification.interactionCluster ?? undefined,
    interactionHints: element.interactionHints ?? undefined,
    intentHint: classification.intentHint,
    observationId: observation.observationId,
    page: {
      pageKey: observation.page?.pageKey ?? null,
      title: observation.page?.title ?? null,
      urlPath,
    },
    reasons: classification.reasons,
    requiresRedaction: classification.requiresRedaction === true,
    risk: classification.risk,
    contentRegion: classifyCandidateContentRegion({ element, observation }),
    dom: summarizeDomEvidence(element.dom),
    snapshotLineIndex: element.lineIndex,
    snapshotSection: element.snapshotSection ?? undefined,
    source,
    targetText: element.text,
    transitionScope,
  };
}

function classifyCandidateContentRegion({ element, observation }) {
  const domRegion = normalizeContentRegion(element.dom?.region);
  if (domRegion) {
    return domRegion;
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

function normalizeContentRegion(region) {
  const value = String(region ?? '').trim().toLowerCase();
  return value === 'shell' || value === 'main' || value === 'modal' ? value : null;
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

function isLocalStateRuleSeedCandidate(candidate, observation) {
  if (!isLikelyBusinessChildPage(observation)) {
    return false;
  }
  if (candidate.action !== 'shadow' || candidate.allowedToExplore === true) {
    return false;
  }
  if (!MODEL_AUTO_EXPLORE_RISKS.has(candidate.risk) && candidate.risk !== 'unknown') {
    return false;
  }
  if (candidate.contentRegion === 'shell') {
    return false;
  }
  if (isModalLikeCandidate(candidate) || isLowValueAutoExploreText(candidate.targetText)) {
    return false;
  }
  if (candidate.candidateClass === 'shell_route' || candidate.candidateClass === 'record_boundary') {
    return false;
  }
  if (candidate.transitionScope === 'cross_page') {
    return false;
  }
  return (
    candidate.candidateClass === 'state_control' ||
    isLikelyCategoryPickerCandidate(candidate, observation) ||
    isLikelyGenericStateControlCandidate(candidate)
  );
}

function isLikelyBusinessChildPage(observation) {
  return !isLikelyHubPage({
    title: String(observation?.page?.title ?? ''),
    urlPath: safeUrlPath(observation?.page?.url),
  });
}

function isLikelyCategoryPickerCandidate(candidate, observation) {
  const text = String(candidate?.targetText ?? '').trim();
  const pageText = `${safeUrlPath(observation?.page?.url) ?? ''} ${
    observation?.snapshot?.text ?? ''
  }`;
  if (!text || text.length > 24) {
    return false;
  }
  if (!/选择分类|搜索分类|商品类目|发布该类商品|\/goods\/category|category/u.test(pageText)) {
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
  if (isLikelyShellNavigationText(text)) {
    return false;
  }
  if (candidate.elementKind !== 'clickable' && candidate.elementKind !== 'text') {
    return false;
  }
  return (
    candidate.snapshotSection === 'cursor_interactive' ||
    candidate.dom?.semanticHints?.includes('category') ||
    candidate.dom?.semanticHints?.includes('picker') ||
    candidate.contentRegion === 'main'
  );
}

function isLikelyGenericStateControlCandidate(candidate) {
  const text = String(candidate?.targetText ?? '').trim();
  const hints = new Set(
    Array.isArray(candidate?.dom?.semanticHints)
      ? candidate.dom.semanticHints.map((hint) => String(hint).trim().toLowerCase())
      : [],
  );
  return (
    candidate.elementKind === 'tab' ||
    hints.has('tab') ||
    hints.has('filter') ||
    hints.has('sort') ||
    hints.has('pagination') ||
    hints.has('picker') ||
    /^(全部|不限|更多|展开|收起|下一页|上一页|下页|上页|综合|最新|价格|销量|热度)$/u.test(text) ||
    /排序|筛选|分页/u.test(text)
  );
}

function isModalLikeCandidate(candidate) {
  const hints = new Set(
    Array.isArray(candidate?.dom?.semanticHints)
      ? candidate.dom.semanticHints.map((hint) => String(hint).trim().toLowerCase())
      : [],
  );
  return (
    candidate.candidateClass === 'modal_control' ||
    candidate.transitionScope === 'modal' ||
    candidate.contentRegion === 'modal' ||
    candidate.dom?.region === 'modal' ||
    hints.has('modal') ||
    hints.has('drawer') ||
    hints.has('overlay')
  );
}

function normalizeModelNavigationCandidates({
  elements,
  explorationProfile,
  modelCandidate,
  observation,
  policy,
}) {
  const proposals = extractModelNavigationProposals(modelCandidate);

  return proposals.flatMap((proposal) => {
    const element = resolveNavigationCandidateElement({ elements, proposal });
    if (!element) {
      return [];
    }
    const ruleClassification = classifyNavigationElement(element, policy, {
      explorationProfile,
    });
    const modelAction = normalizeCandidateAction(proposal.action);
    const candidateClass = normalizeCandidateClass(proposal.candidateClass ?? proposal.class);
    const transitionScope =
      normalizeTransitionScope(proposal.transitionScope ?? proposal.scope) ??
      ruleClassification.transitionScope;
    const action = normalizeModelActionAgainstLocalGuards({
      candidateClass,
      element,
      modelAction,
      ruleClassification,
      transitionScope,
    });
    const risk = normalizeModelCandidateRisk({
      proposalRisk: proposal.risk,
      ruleRisk: ruleClassification.risk,
    });
    const allowedToExplore =
      action === 'auto_explore' &&
      ruleClassification.action !== 'ignore' &&
      MODEL_AUTO_EXPLORE_RISKS.has(risk);
    const confidence = Math.min(
      clampConfidence(proposal.confidence),
      ruleClassification.risk === 'unknown' ? 0.65 : 1,
    );
    const expectedOutcome = normalizeString(proposal.expectedOutcome ?? proposal.expected_outcome);
    const interactionCluster = normalizeInteractionClusterProposal(
      proposal.interactionCluster ?? proposal.interaction_cluster ?? proposal.cluster,
    );

    return [
      createNavigationCandidate({
        classification: {
          ...ruleClassification,
          action,
          allowedToExplore,
          businessDomain:
            normalizeBusinessDomain(proposal.businessDomain, policy) ??
            ruleClassification.businessDomain,
          candidateClass,
          confidence,
          expectedOutcome,
          interactionCluster,
          intentHint: normalizeIntent(proposal.intentHint) || ruleClassification.intentHint,
          reasons: [
            typeof proposal.reason === 'string' && proposal.reason.trim().length > 0
              ? proposal.reason.trim()
              : 'model proposed this navigation candidate',
            ...ruleClassification.reasons,
          ],
          risk,
          transitionScope,
        },
        element,
        observation,
        source: 'model',
      }),
    ];
  });
}

function normalizeModelActionAgainstLocalGuards({
  candidateClass,
  element,
  modelAction,
  ruleClassification,
  transitionScope,
}) {
  if (ruleClassification.risk === 'high_risk_action') {
    return 'record_only';
  }
  const proposedAction = modelAction ?? ruleClassification.action;
  if (proposedAction !== 'auto_explore') {
    return proposedAction;
  }
  if (
    candidateClass === 'modal_control' ||
    transitionScope === 'modal' ||
    ruleClassification.candidateClass === 'modal_control' ||
    ruleClassification.transitionScope === 'modal' ||
    isModalLikeElement(element)
  ) {
    return 'shadow';
  }
  if (isLowValueAutoExploreText(element.text)) {
    return 'shadow';
  }
  return proposedAction;
}

function isModalLikeElement(element) {
  const hints = new Set(
    Array.isArray(element?.dom?.semanticHints)
      ? element.dom.semanticHints.map((hint) => String(hint).trim().toLowerCase())
      : [],
  );
  return (
    element?.kind === 'dialog' ||
    element?.dom?.region === 'modal' ||
    element?.dom?.prediction === 'modal_control' ||
    hints.has('modal') ||
    hints.has('drawer') ||
    hints.has('overlay')
  );
}

function hasBlockingOverlaySignal(elements) {
  return elements.some((element) => {
    if (isModalLikeElement(element)) {
      return true;
    }
    const text = String(element?.text ?? '');
    return /弹窗|公告|新手引导|引导|关闭弹窗|不再提示|不再提醒|稍后再说|免责声明|开启自动发货|自动发货后/u.test(
      text,
    );
  });
}

function extractModelNavigationProposals(modelCandidate) {
  const proposals = [];
  if (Array.isArray(modelCandidate?.candidates)) {
    proposals.push(...modelCandidate.candidates);
  }
  if (Array.isArray(modelCandidate?.navigationCandidates)) {
    proposals.push(...modelCandidate.navigationCandidates);
  }
  proposals.push(
    ...createModelNavigationProposalsFromIds({
      action: 'auto_explore',
      confidence: 0.84,
      ids: modelCandidate?.auto ?? modelCandidate?.autoExplore,
      reason: 'model selected this element id for staged exploration',
      risk: 'navigation_readonly',
    }),
  );
  proposals.push(
    ...createModelNavigationProposalsFromIds({
      action: 'record_only',
      confidence: 0.9,
      ids: modelCandidate?.recordOnly ?? modelCandidate?.record_only,
      reason: 'model marked this element id as a record-only boundary',
      risk: 'high_risk_action',
    }),
  );
  proposals.push(
    ...createModelNavigationProposalsFromIds({
      action: 'shadow',
      confidence: 0.58,
      ids: modelCandidate?.shadow,
      reason: 'model recorded this element id without prioritizing exploration',
      risk: 'navigation_readonly',
    }),
  );
  proposals.push(
    ...createModelNavigationProposalsFromIds({
      action: 'ignore',
      confidence: 0.4,
      ids: modelCandidate?.ignore,
      reason: 'model ignored this element id for navigation discovery',
      risk: 'unknown',
    }),
  );
  return proposals;
}

function createModelNavigationProposalsFromIds({ action, confidence, ids, reason, risk }) {
  if (!Array.isArray(ids)) {
    return [];
  }
  const seen = new Set();
  return ids.flatMap((entry) => {
    const id = normalizeElementId(entry);
    if (!Number.isInteger(id) || seen.has(id)) {
      return [];
    }
    seen.add(id);
    return [
      {
        action,
        confidence,
        element: id,
        reason,
        risk,
      },
    ];
  });
}

function resolveNavigationCandidateElement({ elements, proposal }) {
  const targetText = typeof proposal.targetText === 'string' ? proposal.targetText.trim() : '';
  if (Number.isInteger(proposal.element)) {
    const exact = elements.find((element) => element.element === proposal.element);
    if (exact && isModelProposalTextCompatible({ element: exact, targetText })) {
      return exact;
    }
  }
  if (targetText.length === 0) {
    return null;
  }
  return (
    elements.find((element) => element.text === targetText) ??
    elements.find(
      (element) => element.text.includes(targetText) || targetText.includes(element.text),
    ) ??
    null
  );
}

function isModelProposalTextCompatible({ element, targetText }) {
  if (targetText.length === 0) {
    return true;
  }
  return (
    element.text === targetText ||
    element.text.includes(targetText) ||
    targetText.includes(element.text)
  );
}

function dedupeNavigationCandidates(candidates) {
  const seen = new Map();
  for (const candidate of candidates) {
    const key = `${candidate.observationId}:${candidate.element}`;
    const existing = seen.get(key);
    if (!existing || compareNavigationCandidates(candidate, existing) < 0) {
      seen.set(key, candidate);
    }
  }
  return [...seen.values()];
}

function compareNavigationCandidates(left, right) {
  const actionScore = { auto_explore: 0, record_only: 1, shadow: 2, ignore: 3 };
  const leftScore = actionScore[left.action] ?? 9;
  const rightScore = actionScore[right.action] ?? 9;
  if (leftScore !== rightScore) {
    return leftScore - rightScore;
  }
  const leftSourceScore = navigationCandidateSourceScore(left.source);
  const rightSourceScore = navigationCandidateSourceScore(right.source);
  if (leftSourceScore !== rightSourceScore) {
    return leftSourceScore - rightSourceScore;
  }
  if (left.confidence !== right.confidence) {
    return right.confidence - left.confidence;
  }
  return left.element - right.element;
}

function navigationCandidateSourceScore(source) {
  return source === 'model' ? 0 : source === 'rule' ? 1 : 2;
}

export function getSafeNavigationIntentIds(navigationPolicy) {
  const policy = normalizeNavigationPolicy(navigationPolicy);
  return Object.keys(policy.safeNavigationIntents);
}

export function getSafeNavigationIntentConfig(navigationPolicy, intentId) {
  const policy = normalizeNavigationPolicy(navigationPolicy);
  return policy.safeNavigationIntents[intentId] ?? null;
}

export function getAutoExploreDomainPriority(navigationPolicy) {
  const policy = normalizeNavigationPolicy(navigationPolicy);
  return policy.autoExploreDomainPriority;
}

export function shouldSkipAutoExploreBusinessDomain(navigationPolicy, businessDomain) {
  const policy = normalizeNavigationPolicy(navigationPolicy);
  return policy.skipAutoExploreBusinessDomains.has(businessDomain);
}

function inferBusinessDomainFromText(text, policy) {
  const entry = policy.readOnlyNavigationText.find((candidate) =>
    matchesAnyTextPattern(candidate.targetText, text),
  );
  return entry?.businessDomain ?? 'unknown';
}

function inferIntentHintFromText(text, policy) {
  const entry = policy.readOnlyNavigationText.find((candidate) =>
    matchesAnyTextPattern(candidate.targetText, text),
  );
  return entry?.intentHint ?? 'unknown';
}

function normalizeExplorationProfile(value) {
  return value === 'broad' ? 'broad' : 'focused';
}

function isBroadReadOnlyNavigationElement(element, policy) {
  if (!policy.safeClickKinds.has(element.kind)) {
    return false;
  }
  const text = String(element.text ?? '').trim();
  if (text.length < 2 || text.length > 40) {
    return false;
  }
  if (/^\d+(?:[.,]\d+)?$/.test(text)) {
    return false;
  }
  if (firstBlockedTargetReason(text, policy, []) !== null) {
    return false;
  }
  if (/登录|退出/u.test(text)) {
    return false;
  }
  if (isUnstableContentNavigationText(text)) {
    return false;
  }
  return true;
}

function isUnstableContentNavigationText(text) {
  const value = String(text ?? '').trim();
  if (/[0-9０-９]+(?:\.[0-9]+)?\s*%/u.test(value)) {
    return true;
  }
  if (/^(去查看|查看更多|查看全部|去看看)$/u.test(value)) {
    return true;
  }
  return false;
}

function isLowValueAutoExploreText(text) {
  const value = String(text ?? '').trim();
  if (!value) {
    return true;
  }
  if (/^(查询|重置|清空|搜索|知道了|我知道了|取消|关闭)$/u.test(value)) {
    return true;
  }
  if (/教程|帮助|客户端下载|安装教程|下载详情/u.test(value)) {
    return true;
  }
  return isUnstableContentNavigationText(value);
}

function inferBusinessDomainFromBroadText(text) {
  const value = String(text ?? '');
  if (/订单/u.test(value)) {
    return 'order';
  }
  if (/物流|包裹|发货/u.test(value)) {
    return 'logistics_package';
  }
  if (/售后|退款|退货/u.test(value)) {
    return 'after_sale';
  }
  if (/评价|评论|买家秀/u.test(value)) {
    return 'review';
  }
  if (/数据|分析|访客|流量|转化|经营/u.test(value)) {
    return 'analytics';
  }
  if (/营销|推广|活动|优惠|券/u.test(value)) {
    return 'promotion';
  }
  if (/资金|结算|账单|余额|货款/u.test(value)) {
    return 'settlement';
  }
  if (/商品|机会|库存|价格|类目/u.test(value)) {
    return 'product';
  }
  if (/首页|概览|店铺/u.test(value)) {
    return 'shop_overview';
  }
  return 'unknown';
}

function inferIntentHintFromBroadText(text, businessDomain) {
  const value = String(text ?? '');
  if (/机会/u.test(value)) {
    return 'open_product_opportunity';
  }
  if (/详情|明细|查看/u.test(value)) {
    return 'open_readonly_detail';
  }
  return `open_${businessDomain || 'unknown'}_readonly`;
}

function normalizeCandidateAction(action) {
  const normalized = typeof action === 'string' ? action.trim().toLowerCase() : '';
  return KNOWN_CANDIDATE_ACTIONS.includes(normalized) ? normalized : null;
}

function normalizeCandidateRisk(risk) {
  const normalized = typeof risk === 'string' ? risk.trim().toLowerCase() : '';
  return KNOWN_CANDIDATE_RISKS.includes(normalized) ? normalized : null;
}

function normalizeTransitionScope(value) {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return KNOWN_TRANSITION_SCOPES.includes(normalized) ? normalized : null;
}

function normalizeCandidateClass(value) {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return [
    'shell_route',
    'main_route',
    'state_control',
    'modal_control',
    'record_boundary',
    'low_value_shadow',
    'unknown',
  ].includes(normalized)
    ? normalized
    : null;
}

function normalizeInteractionClusterProposal(value) {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const type = normalizeString(value.type ?? value.kind, '');
  const key = normalizeString(value.key ?? value.groupKey ?? value.group_key, '');
  const samplingHint = normalizeString(value.samplingHint ?? value.sampling_hint, '');
  const role = normalizeString(value.role, '');
  if (!type && !key && !samplingHint && !role) {
    return undefined;
  }
  return {
    ...(type ? { type } : {}),
    ...(key ? { key } : {}),
    ...(role ? { role } : {}),
    ...(samplingHint ? { samplingHint } : {}),
  };
}

function inferTransitionScopeFromElement(element) {
  const hrefPath = safeUrlPath(element?.dom?.href);
  if (hrefPath && hrefPath !== '#') {
    return 'cross_page';
  }
  const text = String(element?.text ?? '').trim();
  if (element?.kind === 'tab' || isLikelyInPageTransitionText(text)) {
    return 'in_page';
  }
  if (element?.kind === 'clickable') {
    return isLikelyGlobalNavigationText(text) ? 'cross_page' : 'in_page';
  }
  return 'cross_page';
}

function refineTransitionScopeFromHref({ currentUrlPath, element, proposedScope }) {
  const hrefPath = safeUrlPath(element?.dom?.href);
  if (!hrefPath || hrefPath === '#') {
    return proposedScope;
  }
  const normalizedCurrent = normalizeComparablePath(currentUrlPath);
  const normalizedHref = normalizeComparablePath(hrefPath);
  if (normalizedHref && normalizedCurrent && normalizedHref !== normalizedCurrent) {
    return 'cross_page';
  }
  return proposedScope;
}

function normalizeComparablePath(value) {
  return String(value ?? '').replace(/\/+$/u, '') || String(value ?? '');
}

function isLikelyInPageTransitionText(text) {
  if (!text || text.length > 20) {
    return false;
  }
  return /排序|筛选|全部|更多|展开|收起|下一页|上一页|下页|上页|热度|价格|销量|最新|综合|不限/u.test(
    text,
  );
}

function isLikelyGlobalNavigationText(text) {
  if (!text || text.length > 24) {
    return false;
  }
  return /首页|商品管理|发布新商品|订单|售后|物流|发货|数据|评价|营销|活动|资金|结算|价格管理|消费者体验|打单|开票|客服/u.test(
    text,
  );
}

function normalizeModelCandidateRisk({ proposalRisk, ruleRisk }) {
  if (ruleRisk === 'high_risk_action') {
    return 'high_risk_action';
  }
  if (ruleRisk === 'navigation_sensitive_readonly') {
    return 'navigation_sensitive_readonly';
  }
  return normalizeCandidateRisk(proposalRisk) ?? ruleRisk;
}

function normalizeBusinessDomain(value, policy) {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return policy.businessDomains.has(normalized) ? normalized : null;
}

function normalizeNavigationPolicy(navigationPolicy) {
  const safeNavigationIntents = Object.fromEntries(
    Object.entries(navigationPolicy?.safeNavigationIntents ?? {}).map(([intentId, config]) => [
      intentId,
      {
        businessDomain: normalizeString(config?.businessDomain, 'unknown'),
        expectedNodeId: normalizeString(config?.expectedNodeId, ''),
        label: normalizeString(config?.label, intentId),
        targetText: normalizeTextPatterns(config?.targetText),
      },
    ]),
  );
  const readOnlyNavigationText = (navigationPolicy?.readOnlyNavigationText ?? []).map((entry) => ({
    businessDomain: normalizeString(entry?.businessDomain, 'unknown'),
    intentHint: normalizeString(entry?.intentHint, 'unknown'),
    requiresRedaction: entry?.requiresRedaction === true,
    risk: normalizeCandidateRisk(entry?.risk) ?? 'navigation_readonly',
    targetText: normalizeTextPatterns(entry?.targetText),
  }));
  const businessDomains = new Set(['unknown']);
  for (const config of Object.values(safeNavigationIntents)) {
    businessDomains.add(config.businessDomain);
  }
  for (const entry of readOnlyNavigationText) {
    businessDomains.add(entry.businessDomain);
  }

  return {
    autoExploreDomainPriority: normalizeStringArray(navigationPolicy?.autoExploreDomainPriority),
    blockedTargetText: normalizeTextPatterns(navigationPolicy?.blockedTargetText),
    businessDomains,
    detailNavigationText: normalizeTextPatterns(navigationPolicy?.detailNavigationText),
    readOnlyNavigationText,
    safeClickKinds: new Set(
      normalizeStringArray(navigationPolicy?.safeClickKinds, DEFAULT_SAFE_CLICK_KINDS).map((kind) =>
        normalizeElementKind(kind),
      ),
    ),
    safeNavigationIntents,
    skipAutoExploreBusinessDomains: new Set(
      normalizeStringArray(navigationPolicy?.skipAutoExploreBusinessDomains),
    ),
  };
}

function matchesAnyTextPattern(patterns, text) {
  return patterns.some((pattern) => matchesTextPattern(pattern, text));
}

function matchesTextPattern(pattern, text) {
  const target = String(text ?? '');
  if (typeof pattern === 'string') {
    return pattern.length > 0 && target.includes(pattern);
  }
  if (pattern && typeof pattern === 'object' && typeof pattern.contains === 'string') {
    return pattern.contains.length > 0 && target.includes(pattern.contains);
  }
  return false;
}

function normalizeTextPatterns(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') {
          return item.trim();
        }
        if (item && typeof item === 'object' && typeof item.contains === 'string') {
          return { contains: item.contains.trim() };
        }
        return '';
      })
      .filter((item) => (typeof item === 'string' ? item.length > 0 : item.contains.length > 0));
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return [value.trim()];
  }
  return [];
}

function normalizeStringArray(value, fallback = []) {
  return Array.isArray(value)
    ? value
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter((item) => item.length > 0)
    : [...fallback];
}

function normalizeString(value, fallback) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

function normalizePageId(value) {
  if (Number.isInteger(value)) {
    return value;
  }
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    return Number(value);
  }
  return null;
}

function normalizeElementId(value) {
  if (Number.isInteger(value)) {
    return value;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return Number(value.trim());
  }
  return null;
}

function removeUndefined(value) {
  return Object.fromEntries(
    Object.entries(value).filter(([_key, entryValue]) => entryValue !== undefined),
  );
}

function safeUrlPath(url) {
  if (typeof url !== 'string' || url.length === 0) {
    return null;
  }
  try {
    return new URL(url).pathname;
  } catch {
    return url.split('?')[0].split('#')[0];
  }
}
