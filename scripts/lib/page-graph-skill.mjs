import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

export const DEFAULT_PAGE_GRAPH_PATH = 'fixtures/page-graph/tk-product-manage.graph.json';

export async function loadPageGraphSkill(skillDir) {
  const rootDir = resolveFromCwd(skillDir);
  const manifestPath = path.join(rootDir, 'skill.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  validateSkillManifest(manifest, manifestPath);

  const graphPath = resolveSkillAsset(rootDir, manifest.pageGraph);
  const graph = await readJsonFile(graphPath);
  validateSkillGraph({ graph, graphPath, manifest, manifestPath });

  const cachePolicyPath = optionalSkillAsset(rootDir, manifest.cachePolicy);
  const navigationPolicyPath = optionalSkillAsset(rootDir, manifest.navigationPolicy);
  const ontologyPath = optionalSkillAsset(rootDir, manifest.ontology);
  const safetyPolicyPath = optionalSkillAsset(rootDir, manifest.safetyPolicy);
  const rulesPath = optionalSkillAsset(rootDir, manifest.rules);
  const tasksPath = optionalSkillAsset(rootDir, manifest.tasks);
  const recoveryPath = optionalSkillAsset(rootDir, manifest.recoveryGraph);
  const capabilityPaths = Object.fromEntries(
    Object.entries(manifest.capabilities ?? {}).map(([capabilityId, capabilityPath]) => [
      capabilityId,
      resolveSkillAsset(rootDir, capabilityPath),
    ]),
  );
  const configPath = manifest.skillConfig === undefined ? undefined : optionalSkillAsset(rootDir, manifest.skillConfig);
  const contextPaths = Object.fromEntries(
    Object.entries(manifest.contexts ?? {}).map(([name, contextPath]) => [
      name,
      resolveSkillAsset(rootDir, contextPath),
    ]),
  );

  const cachePolicy = await maybeReadJsonFile(cachePolicyPath);
  const navigationPolicy = await maybeReadJsonFile(navigationPolicyPath);
  const ontology = await maybeReadJsonFile(ontologyPath);
  const safetyPolicy = await maybeReadJsonFile(safetyPolicyPath);
  const rules = await maybeReadJsonFile(rulesPath);
  const tasks = await maybeReadJsonFile(tasksPath);
  const recovery = await maybeReadJsonFile(recoveryPath);
  const capabilities = Object.fromEntries(
    await Promise.all(
      Object.entries(capabilityPaths).map(async ([capabilityId, capabilityPath]) => [
        capabilityId,
        await readJsonFile(capabilityPath),
      ]),
    ),
  );
  const config = await maybeReadJsonFile(configPath);
  const contexts = Object.fromEntries(
    await Promise.all(
      Object.entries(contextPaths).map(async ([name, contextPath]) => [
        name,
        await readJsonFile(contextPath),
      ]),
    ),
  );

  validateSkillConfig({ config, configPath, graph, manifest });
  validateSkillOntology({ graph, manifest, ontology, ontologyPath });
  validatePolicySkillIds({
    cachePolicy,
    cachePolicyPath,
    manifest,
    navigationPolicy,
    navigationPolicyPath,
    rules,
    rulesPath,
    safetyPolicy,
    safetyPolicyPath,
  });
  validateSkillContexts({ contextPaths, contexts, manifest });
  validateSafetyPolicy({ graph, manifest, safetyPolicy, safetyPolicyPath });
  validateCachePolicy({ cachePolicy, cachePolicyPath, graph, manifest });
  validateNavigationPolicy({ graph, manifest, navigationPolicy, navigationPolicyPath });
  validateSkillTasks({ manifest, tasks, tasksPath });
  validateSkillRecovery({ manifest, recovery, recoveryPath });
  validateSkillCapabilities({ capabilities, capabilityPaths, manifest });

  return {
    cachePolicy,
    cachePolicyPath,
    capabilities,
    capabilityPaths,
    config,
    configPath,
    contextPaths,
    contexts,
    defaultObservationPath:
      manifest.fixtures?.defaultObservation === undefined
        ? undefined
        : resolveSkillAsset(rootDir, manifest.fixtures.defaultObservation),
    defaultReplayInputPath:
      manifest.fixtures?.defaultReplayInput === undefined
        ? undefined
        : resolveSkillAsset(rootDir, manifest.fixtures.defaultReplayInput),
    graph,
    graphPath,
    manifest,
    manifestPath,
    navigationPolicy,
    navigationPolicyPath,
    ontology,
    ontologyPath,
    recovery,
    recoveryPath,
    rules,
    rulesPath,
    rootDir,
    safetyPolicy,
    safetyPolicyPath,
    tasks,
    tasksPath,
  };
}

export function resolveFromCwd(filePath) {
  return path.isAbsolute(filePath) ? filePath : path.resolve(process.cwd(), filePath);
}

export async function readJsonFile(filePath) {
  return JSON.parse(await readFile(resolveFromCwd(filePath), 'utf8'));
}

async function maybeReadJsonFile(filePath) {
  if (filePath === undefined) {
    return undefined;
  }
  await access(filePath);
  return readJsonFile(filePath);
}

function resolveSkillAsset(rootDir, assetPath) {
  return path.isAbsolute(assetPath) ? assetPath : path.join(rootDir, assetPath);
}

function optionalSkillAsset(rootDir, assetPath) {
  return assetPath === undefined ? undefined : resolveSkillAsset(rootDir, assetPath);
}

function validateSkillManifest(manifest, manifestPath) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error(`${manifestPath}: skill manifest must be an object`);
  }
  for (const key of ['skillId', 'platform', 'pageGraph']) {
    if (typeof manifest[key] !== 'string' || manifest[key].trim().length === 0) {
      throw new Error(`${manifestPath}: skill manifest requires ${key}`);
    }
  }
}

function validateSkillGraph({ graph, graphPath, manifest, manifestPath }) {
  if (!graph || typeof graph !== 'object' || Array.isArray(graph)) {
    throw new Error(`${graphPath}: page graph must be an object`);
  }
  if (graph.platform !== manifest.platform) {
    throw new Error(
      `${manifestPath}: platform ${manifest.platform} does not match graph platform ${graph.platform}`,
    );
  }
}

function validateSkillConfig({ config, configPath, graph, manifest }) {
  if (config === undefined) {
    return;
  }
  for (const key of ['id', 'type', 'mode', 'risk', 'workflow', 'verify', 'graph']) {
    if (config[key] === undefined) {
      throw new Error(`${configPath}: skill config requires ${key}`);
    }
  }
  if (!String(config.id).startsWith(`${manifest.platform}.`)) {
    throw new Error(`${configPath}: skill id must be prefixed with ${manifest.platform}.`);
  }

  validateGraphRefs({
    configPath,
    graph,
    graphRefs: config.graph,
  });
}

function validateGraphRefs({ configPath, graph, graphRefs }) {
  const pageKeys = new Set(graph.nodes?.map((node) => graphNodeToPageKey(node.nodeId)) ?? []);
  const nodeIds = new Set(graph.nodes?.map((node) => node.nodeId) ?? []);
  const sourceIds = new Set(
    graph.informationSources?.map((source) => source.sourceId).filter(Boolean) ?? [],
  );
  const actionIds = new Set(graph.actions?.map((action) => action.actionId).filter(Boolean) ?? []);

  for (const pageRef of graphRefs.pages ?? []) {
    if (!pageKeys.has(pageRef) && !nodeIds.has(pageRef)) {
      throw new Error(`${configPath}: unknown page reference ${pageRef}`);
    }
  }
  for (const sourceRef of graphRefs.information_sources ?? []) {
    if (!sourceIds.has(sourceRef)) {
      throw new Error(`${configPath}: unknown information source reference ${sourceRef}`);
    }
  }
  for (const actionRef of graphRefs.actions ?? []) {
    if (!actionIds.has(actionRef)) {
      throw new Error(`${configPath}: unknown action reference ${actionRef}`);
    }
  }
}

function validateSkillOntology({ graph, manifest, ontology, ontologyPath }) {
  if (manifest.ontology === undefined) {
    return;
  }
  if (!ontology || typeof ontology !== 'object' || Array.isArray(ontology)) {
    throw new Error(`${ontologyPath}: ontology must be an object`);
  }
  if (ontology.ontologyId !== 'ecommerce-core') {
    throw new Error(`${ontologyPath}: ontologyId must be ecommerce-core`);
  }

  const objectIds = new Set(Object.keys(ontology.businessObjects ?? {}));
  if (objectIds.size === 0) {
    throw new Error(`${ontologyPath}: ontology requires businessObjects`);
  }

  for (const objectId of Object.keys(graph.businessObjects ?? {})) {
    if (!objectIds.has(objectId)) {
      throw new Error(`${manifest.skillId}: graph businessObject ${objectId} is not in ontology`);
    }
  }

  for (const node of graph.nodes ?? []) {
    if (typeof node.businessDomain === 'string' && !objectIds.has(node.businessDomain)) {
      throw new Error(
        `${manifest.skillId}: node ${node.nodeId} businessDomain ${node.businessDomain} is not in ontology`,
      );
    }
  }

  for (const source of graph.informationSources ?? []) {
    if (typeof source.object === 'string' && !objectIds.has(source.object)) {
      throw new Error(
        `${manifest.skillId}: information source ${source.sourceId} object ${source.object} is not in ontology`,
      );
    }
  }
}

function validatePolicySkillIds({
  cachePolicy,
  cachePolicyPath,
  manifest,
  rules,
  rulesPath,
  safetyPolicy,
  safetyPolicyPath,
}) {
  for (const [payload, filePath] of [
    [cachePolicy, cachePolicyPath],
    [rules, rulesPath],
    [safetyPolicy, safetyPolicyPath],
  ]) {
    if (payload === undefined) {
      continue;
    }
    if (payload.skillId !== manifest.skillId) {
      throw new Error(`${filePath}: skillId must match manifest skillId ${manifest.skillId}`);
    }
  }
}

function validateSafetyPolicy({ graph, manifest, safetyPolicy, safetyPolicyPath }) {
  if (safetyPolicy === undefined) {
    return;
  }
  if (safetyPolicy.defaultMode !== 'read_only') {
    throw new Error(`${safetyPolicyPath}: defaultMode must stay read_only for ${manifest.skillId}`);
  }

  const actionIds = new Set(graph.actions?.map((action) => action.actionId).filter(Boolean) ?? []);
  for (const actionId of [
    ...(safetyPolicy.allowedWithoutConfirmation ?? []),
    ...(safetyPolicy.requiresConfirmation ?? []),
  ]) {
    if (!actionIds.has(actionId)) {
      throw new Error(`${safetyPolicyPath}: action ${actionId} is not present in page graph`);
    }
  }
}

function validateCachePolicy({ cachePolicy, cachePolicyPath, graph }) {
  if (cachePolicy === undefined) {
    return;
  }
  const pageKeys = new Set(graph.nodes?.map((node) => graphNodeToPageKey(node.nodeId)) ?? []);
  for (const record of cachePolicy.records ?? []) {
    if (!pageKeys.has(record.pageKey)) {
      throw new Error(`${cachePolicyPath}: unknown cache policy pageKey ${record.pageKey}`);
    }
  }
}

function validateNavigationPolicy({ graph, manifest, navigationPolicy, navigationPolicyPath }) {
  if (navigationPolicy === undefined) {
    return;
  }
  if (
    !navigationPolicy ||
    typeof navigationPolicy !== 'object' ||
    Array.isArray(navigationPolicy)
  ) {
    throw new Error(`${navigationPolicyPath}: navigation policy must be an object`);
  }
  if (navigationPolicy.skillId !== manifest.skillId) {
    throw new Error(
      `${navigationPolicyPath}: skillId must match manifest skillId ${manifest.skillId}`,
    );
  }
  validateStringArray(navigationPolicyPath, navigationPolicy.safeClickKinds, 'safeClickKinds');
  validateStringArray(
    navigationPolicyPath,
    navigationPolicy.blockedTargetText,
    'blockedTargetText',
  );
  validateStringArray(
    navigationPolicyPath,
    navigationPolicy.detailNavigationText,
    'detailNavigationText',
  );
  validateOptionalStringArray(
    navigationPolicyPath,
    navigationPolicy.sharedNavigationText,
    'sharedNavigationText',
  );
  validateStringArray(
    navigationPolicyPath,
    navigationPolicy.autoExploreDomainPriority,
    'autoExploreDomainPriority',
  );
  validateStringArray(
    navigationPolicyPath,
    navigationPolicy.skipAutoExploreBusinessDomains,
    'skipAutoExploreBusinessDomains',
  );

  const nodeIds = new Set(graph.nodes?.map((node) => node.nodeId) ?? []);
  const graphDomains = new Set(Object.keys(graph.businessObjects ?? {}));
  graphDomains.add('unknown');
  const safeIntents = navigationPolicy.safeNavigationIntents;
  if (!safeIntents || typeof safeIntents !== 'object' || Array.isArray(safeIntents)) {
    throw new Error(`${navigationPolicyPath}: safeNavigationIntents must be an object`);
  }
  for (const [intentId, intent] of Object.entries(safeIntents)) {
    if (typeof intentId !== 'string' || intentId.trim().length === 0) {
      throw new Error(`${navigationPolicyPath}: safeNavigationIntents contains an empty intent id`);
    }
    for (const key of ['expectedNodeId', 'businessDomain', 'targetText']) {
      if (intent?.[key] === undefined) {
        throw new Error(`${navigationPolicyPath}: intent ${intentId} requires ${key}`);
      }
    }
    if (!nodeIds.has(intent.expectedNodeId)) {
      throw new Error(
        `${navigationPolicyPath}: intent ${intentId} expectedNodeId ${intent.expectedNodeId} is not present in page graph`,
      );
    }
    if (!graphDomains.has(intent.businessDomain)) {
      throw new Error(
        `${navigationPolicyPath}: intent ${intentId} businessDomain ${intent.businessDomain} is not in graph businessObjects`,
      );
    }
    validateStringArray(
      navigationPolicyPath,
      intent.targetText,
      `safeNavigationIntents.${intentId}.targetText`,
    );
  }

  if (!Array.isArray(navigationPolicy.readOnlyNavigationText)) {
    throw new Error(`${navigationPolicyPath}: readOnlyNavigationText must be an array`);
  }
  for (const [index, entry] of navigationPolicy.readOnlyNavigationText.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(
        `${navigationPolicyPath}: readOnlyNavigationText[${index}] must be an object`,
      );
    }
    for (const key of ['businessDomain', 'intentHint', 'risk', 'targetText']) {
      if (entry[key] === undefined) {
        throw new Error(
          `${navigationPolicyPath}: readOnlyNavigationText[${index}] requires ${key}`,
        );
      }
    }
    if (!graphDomains.has(entry.businessDomain)) {
      throw new Error(
        `${navigationPolicyPath}: readOnlyNavigationText[${index}] businessDomain ${entry.businessDomain} is not in graph businessObjects`,
      );
    }
    if (!['navigation_readonly', 'navigation_sensitive_readonly'].includes(entry.risk)) {
      throw new Error(
        `${navigationPolicyPath}: readOnlyNavigationText[${index}] risk must be navigation_readonly or navigation_sensitive_readonly`,
      );
    }
    validateStringArray(
      navigationPolicyPath,
      entry.targetText,
      `readOnlyNavigationText[${index}].targetText`,
    );
  }
}

function validateStringArray(filePath, value, key) {
  if (!Array.isArray(value)) {
    throw new Error(`${filePath}: ${key} must be an array`);
  }
  for (const [index, item] of value.entries()) {
    if (typeof item !== 'string' || item.trim().length === 0) {
      throw new Error(`${filePath}: ${key}[${index}] must be a non-empty string`);
    }
  }
}

function validateOptionalStringArray(filePath, value, key) {
  if (value === undefined) {
    return;
  }
  validateStringArray(filePath, value, key);
}

function validateSkillTasks({ manifest, tasks, tasksPath }) {
  if (tasks === undefined) {
    return;
  }
  if (!tasks || typeof tasks !== 'object' || Array.isArray(tasks)) {
    throw new Error(`${tasksPath}: tasks must be an object`);
  }
  if (tasks.skillId !== manifest.skillId) {
    throw new Error(`${tasksPath}: skillId must match manifest skillId ${manifest.skillId}`);
  }
  if (!Array.isArray(tasks.tasks)) {
    throw new Error(`${tasksPath}: tasks.tasks must be an array`);
  }
  for (const [index, task] of tasks.tasks.entries()) {
    for (const key of ['taskId', 'intent', 'corpusEntryId', 'expected']) {
      if (task?.[key] === undefined) {
        throw new Error(`${tasksPath}: task ${index} requires ${key}`);
      }
    }
  }
}

function validateSkillRecovery({ manifest, recovery, recoveryPath }) {
  if (recovery === undefined) {
    return;
  }
  if (!recovery || typeof recovery !== 'object' || Array.isArray(recovery)) {
    throw new Error(`${recoveryPath}: recovery graph must be an object`);
  }
  if (recovery.skillId !== manifest.skillId) {
    throw new Error(`${recoveryPath}: skillId must match manifest skillId ${manifest.skillId}`);
  }
  if (!Array.isArray(recovery.strategies)) {
    throw new Error(`${recoveryPath}: recovery strategies must be an array`);
  }
}

function validateSkillCapabilities({ capabilities, capabilityPaths, manifest }) {
  for (const [capabilityId, capability] of Object.entries(capabilities)) {
    const capabilityPath = capabilityPaths[capabilityId];
    if (capability.skillId !== manifest.skillId) {
      throw new Error(`${capabilityPath}: skillId must match manifest skillId ${manifest.skillId}`);
    }
    if (capability.capabilityId !== capabilityId) {
      throw new Error(`${capabilityPath}: capabilityId must match manifest key ${capabilityId}`);
    }
    if (!Array.isArray(capability.brainContract?.supportedBrains)) {
      throw new Error(`${capabilityPath}: brainContract.supportedBrains must be an array`);
    }
  }
}

function validateSkillContexts({ contextPaths, contexts, manifest }) {
  for (const [name, context] of Object.entries(contexts)) {
    const contextPath = contextPaths[name];
    if (context.platform !== manifest.platform) {
      throw new Error(`${contextPath}: context platform must match ${manifest.platform}`);
    }
    if (typeof context.shopId !== 'string' || context.shopId.trim().length === 0) {
      throw new Error(`${contextPath}: context requires shopId`);
    }
    if (context.loginUser !== null && context.loginUser !== undefined) {
      throw new Error(`${contextPath}: context must not store loginUser`);
    }
  }
}

function graphNodeToPageKey(nodeId) {
  const parts = String(nodeId).split('.');
  const withoutPlatform = parts.length > 1 ? parts.slice(1) : parts;
  return withoutPlatform.join('_');
}
