/**
 * URL and query builders for the live Phoenix Collective public JSON API.
 * Parameter names match https://phoenix-collective.app/api/openapi.json verbatim.
 */

const BASE_URL = 'https://phoenix-collective.app';

const OPERATIONS = {
	rebateCheck: {
		path: '/api/v1/rebate-check',
		params: ['province', 'town', 'postal', 'ref'],
	},
	compareInternet: {
		path: '/api/v1/compare-internet',
		params: ['province', 'town', 'provider', 'ref'],
	},
	posCompare: {
		path: '/api/v1/pos-compare',
		params: [
			'volume',
			'ticket',
			'country',
			'currency',
			'current_provider',
			'current_monthly_software',
			'current_effective_rate_pct',
			'ref',
		],
	},
};

function buildUrl(operation, values = {}) {
	const spec = OPERATIONS[operation];
	if (!spec) {
		throw new Error(`Unknown operation: ${operation}`);
	}

	const url = new URL(spec.path, BASE_URL);
	for (const name of spec.params) {
		const raw = values[name];
		if (raw === undefined || raw === null) continue;
		const text = String(raw).trim();
		if (!text) continue;
		url.searchParams.set(name, text);
	}
	return url.toString();
}

module.exports = { BASE_URL, OPERATIONS, buildUrl };
