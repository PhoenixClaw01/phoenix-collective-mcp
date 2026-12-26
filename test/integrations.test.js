import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import query from '../integrations/n8n-nodes-phoenix-connectivity/query.js';

const { BASE_URL, OPERATIONS, buildUrl } = query;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NODE_TS = join(
	ROOT,
	'integrations/n8n-nodes-phoenix-connectivity/nodes/PhoenixConnectivity/PhoenixConnectivity.node.ts',
);
const WORKFLOW = join(
	ROOT,
	'integrations/n8n-nodes-phoenix-connectivity/workflows/bookkeeper-pos-audit-workflow.json',
);
const PACKAGE_JSON = join(ROOT, 'integrations/n8n-nodes-phoenix-connectivity/package.json');

const nodeSource = readFileSync(NODE_TS, 'utf8');
const workflow = JSON.parse(readFileSync(WORKFLOW, 'utf8'));
const n8nPackage = JSON.parse(readFileSync(PACKAGE_JSON, 'utf8'));

test('n8n package is a community node package pointing at the compiled PhoenixConnectivity node', () => {
	assert.equal(n8nPackage.name, 'n8n-nodes-phoenix-connectivity');
	assert.ok(n8nPackage.keywords.includes('n8n-community-node-package'));
	assert.equal(n8nPackage.n8n.n8nNodesApiVersion, 1);
	assert.deepEqual(n8nPackage.n8n.nodes, [
		'dist/nodes/PhoenixConnectivity/PhoenixConnectivity.node.js',
	]);
});

test('n8n node description exposes the three live operations and optional ref on every operation', () => {
	assert.match(nodeSource, /displayName: 'Phoenix Connectivity'/);
	assert.match(nodeSource, /name: 'phoenixConnectivity'/);
	assert.match(nodeSource, /name: 'Check Canadian Rural Internet Rebates'/);
	assert.match(nodeSource, /value: 'rebateCheck'/);
	assert.match(nodeSource, /name: 'Compare Rural Canadian Internet'/);
	assert.match(nodeSource, /value: 'compareInternet'/);
	assert.match(nodeSource, /name: 'Compare Restaurant \/ Retail POS Switching'/);
	assert.match(nodeSource, /value: 'posCompare'/);
	assert.match(nodeSource, /GET \/api\/v1\/rebate-check/);
	assert.match(nodeSource, /GET \/api\/v1\/compare-internet/);
	assert.match(nodeSource, /GET \/api\/v1\/pos-compare/);

	for (const name of [
		'province',
		'town',
		'postal',
		'provider',
		'volume',
		'ticket',
		'country',
		'currency',
		'current_provider',
		'current_monthly_software',
		'current_effective_rate_pct',
		'ref',
	]) {
		assert.match(nodeSource, new RegExp(`name: '${name}'`), name);
	}

	const refBlock = nodeSource.slice(nodeSource.indexOf("displayName: 'Ref'"));
	assert.match(refBlock, /name: 'ref'/);
	assert.doesNotMatch(refBlock.slice(0, 400), /displayOptions/);
});

test('n8n node parameter schema matches the live OpenAPI query names', () => {
	assert.deepEqual(OPERATIONS.rebateCheck.params, ['province', 'town', 'postal', 'ref']);
	assert.deepEqual(OPERATIONS.compareInternet.params, ['province', 'town', 'provider', 'ref']);
	assert.deepEqual(OPERATIONS.posCompare.params, [
		'volume',
		'ticket',
		'country',
		'currency',
		'current_provider',
		'current_monthly_software',
		'current_effective_rate_pct',
		'ref',
	]);

	for (const [operation, spec] of Object.entries(OPERATIONS)) {
		assert.match(nodeSource, new RegExp(`${operation}: \\[`), operation);
		for (const param of spec.params) {
			assert.match(nodeSource, new RegExp(`'${param}'`), `${operation}.${param}`);
		}
		assert.match(nodeSource, new RegExp(spec.path.replaceAll('/', '\\/')));
	}
});

test('URL and query building for rebate-check uses OpenAPI parameter names', () => {
	assert.equal(BASE_URL, 'https://phoenix-collective.app');
	assert.equal(buildUrl('rebateCheck'), 'https://phoenix-collective.app/api/v1/rebate-check');
	assert.equal(
		buildUrl('rebateCheck', { province: 'NS', ref: 'n8n-demo' }),
		'https://phoenix-collective.app/api/v1/rebate-check?province=NS&ref=n8n-demo',
	);
	assert.equal(
		buildUrl('rebateCheck', { town: 'Kentville', postal: 'B4N1A1', empty: 'nope' }),
		'https://phoenix-collective.app/api/v1/rebate-check?town=Kentville&postal=B4N1A1',
	);
	assert.equal(
		buildUrl('rebateCheck', { province: '  NS  ', ref: '' }),
		'https://phoenix-collective.app/api/v1/rebate-check?province=NS',
	);
});

test('URL and query building for compare-internet uses OpenAPI parameter names', () => {
	assert.equal(
		buildUrl('compareInternet', { province: 'NS', provider: 'starlink', ref: 'n8n-demo' }),
		'https://phoenix-collective.app/api/v1/compare-internet?province=NS&provider=starlink&ref=n8n-demo',
	);
	assert.equal(
		buildUrl('compareInternet', { town: 'Kentville' }),
		'https://phoenix-collective.app/api/v1/compare-internet?town=Kentville',
	);
});

test('URL and query building for pos-compare uses OpenAPI parameter names', () => {
	assert.equal(buildUrl('posCompare'), 'https://phoenix-collective.app/api/v1/pos-compare');
	assert.equal(
		buildUrl('posCompare', {
			volume: '40000',
			ticket: '15',
			country: 'CA',
			currency: 'CAD',
			current_provider: 'Square',
			current_monthly_software: '180',
			current_effective_rate_pct: '3.2',
			ref: 'n8n-bookkeeper',
		}),
		'https://phoenix-collective.app/api/v1/pos-compare?volume=40000&ticket=15&country=CA&currency=CAD&current_provider=Square&current_monthly_software=180&current_effective_rate_pct=3.2&ref=n8n-bookkeeper',
	);
});

test('unknown operations are rejected', () => {
	assert.throws(() => buildUrl('rebate_check'), /Unknown operation/);
});

test('bookkeeper POS audit workflow JSON is valid and wired for pos-compare', () => {
	assert.equal(workflow.name, 'Bookkeeper POS Audit');
	assert.equal(Array.isArray(workflow.nodes), true);
	assert.equal(typeof workflow.connections, 'object');

	const byName = Object.fromEntries(workflow.nodes.map((node) => [node.name, node]));
	assert.equal(byName['Manual Trigger'].type, 'n8n-nodes-base.manualTrigger');
	assert.equal(byName['Webhook Trigger'].type, 'n8n-nodes-base.webhook');
	assert.equal(byName['Phoenix Connectivity'].type, 'n8n-nodes-phoenix-connectivity.phoenixConnectivity');
	assert.equal(byName['Phoenix Connectivity'].parameters.operation, 'posCompare');
	assert.equal(byName['Phoenix Connectivity'].parameters.volume, '40000');
	assert.equal(byName['Phoenix Connectivity'].parameters.ticket, '15');
	assert.equal(byName['Phoenix Connectivity'].parameters.country, 'CA');
	assert.equal(byName['Phoenix Connectivity'].parameters.current_monthly_software, '180');
	assert.equal(byName['Phoenix Connectivity'].parameters.current_effective_rate_pct, '3.2');
	assert.equal(byName['Phoenix Connectivity'].parameters.ref, 'n8n-bookkeeper');
	assert.equal(byName['Format Summary'].type, 'n8n-nodes-base.code');
	assert.match(byName['Format Summary'].parameters.jsCode, /decision_receipt_url/);
	assert.match(byName['Format Summary'].parameters.jsCode, /rankings/);

	assert.deepEqual(workflow.connections['Manual Trigger'].main[0][0], {
		node: 'Phoenix Connectivity',
		type: 'main',
		index: 0,
	});
	assert.deepEqual(workflow.connections['Webhook Trigger'].main[0][0], {
		node: 'Phoenix Connectivity',
		type: 'main',
		index: 0,
	});
	assert.deepEqual(workflow.connections['Phoenix Connectivity'].main[0][0], {
		node: 'Format Summary',
		type: 'main',
		index: 0,
	});

	for (const node of workflow.nodes) {
		assert.equal(typeof node.id, 'string');
		assert.equal(typeof node.name, 'string');
		assert.equal(typeof node.type, 'string');
		assert.equal(Array.isArray(node.position), true);
	}
});

test('starter examples point at the live MCP URL and JSON endpoints', () => {
	const vercel = readFileSync(join(ROOT, 'examples/vercel-ai-sdk/index.ts'), 'utf8');
	const langchain = readFileSync(join(ROOT, 'examples/langchain/index.ts'), 'utf8');
	const curl = readFileSync(join(ROOT, 'examples/curl/README.md'), 'utf8');

	assert.match(vercel, /https:\/\/phoenix-collective\.app\/api\/mcp/);
	assert.match(vercel, /@ai-sdk\/mcp/);
	assert.match(langchain, /\/api\/v1\/rebate-check/);
	assert.match(langchain, /\/api\/v1\/compare-internet/);
	assert.match(langchain, /\/api\/v1\/pos-compare/);
	assert.match(curl, /https:\/\/phoenix-collective\.app\/api\/openapi\.json/);
	assert.match(curl, /\/api\/v1\/rebate-check/);
	assert.match(curl, /\/api\/v1\/compare-internet/);
	assert.match(curl, /\/api\/v1\/pos-compare/);
});
