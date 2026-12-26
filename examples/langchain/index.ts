/**
 * LangChain tool wrappers for the live Phoenix Collective JSON API.
 *
 *   npm install @langchain/core zod
 *   npx tsx examples/langchain/index.ts
 *
 * Query parameter names match https://phoenix-collective.app/api/openapi.json
 */

import { tool } from '@langchain/core/tools';
import { z } from 'zod';

const BASE_URL = 'https://phoenix-collective.app';

async function getJson(path: string, query: Record<string, string | undefined>) {
	const url = new URL(path, BASE_URL);
	for (const [name, value] of Object.entries(query)) {
		if (value === undefined || value.trim() === '') continue;
		url.searchParams.set(name, value);
	}
	const response = await fetch(url, { headers: { Accept: 'application/json' } });
	const body = await response.json();
	if (!response.ok) {
		throw new Error(`${response.status} ${url}: ${JSON.stringify(body)}`);
	}
	return body;
}

export const rebateCheck = tool(
	async ({ province, town, postal, ref }) =>
		getJson('/api/v1/rebate-check', { province, town, postal, ref }),
	{
		name: 'rebate_check',
		description:
			'Provincial Canadian internet rebate status from GET /api/v1/rebate-check. Omit province, town, and postal for every published status. Phoenix cannot decide eligibility.',
		schema: z.object({
			province: z.string().optional().describe('Province or territory code or name, e.g. NS or Nova Scotia.'),
			town: z.string().optional().describe('Published Canadian town name. Used to resolve province when province is omitted.'),
			postal: z.string().optional().describe('Canadian postal code. First letter maps to a province. Not an address check.'),
			ref: z.string().optional().describe('Optional publisher attribution.'),
		}),
	},
);

export const compareInternet = tool(
	async ({ province, town, provider, ref }) =>
		getJson('/api/v1/compare-internet', { province, town, provider, ref }),
	{
		name: 'compare_internet',
		description:
			'Sourced Canadian ISP comparison from GET /api/v1/compare-internet. Optional provider slug such as telus or starlink.',
		schema: z.object({
			province: z.string().optional(),
			town: z.string().optional(),
			provider: z.string().optional().describe('Published comparison slug, e.g. telus or starlink.'),
			ref: z.string().optional().describe('Optional publisher attribution.'),
		}),
	},
);

export const posCompare = tool(
	async ({
		volume,
		ticket,
		country,
		currency,
		current_provider,
		current_monthly_software,
		current_effective_rate_pct,
		ref,
	}) =>
		getJson('/api/v1/pos-compare', {
			volume,
			ticket,
			country,
			currency,
			current_provider,
			current_monthly_software,
			current_effective_rate_pct,
			ref,
		}),
	{
		name: 'pos_compare',
		description:
			'POS and payment-processing comparison from GET /api/v1/pos-compare. volume and ticket default to 40000 and 15. country defaults to CA. Pass current_monthly_software and current_effective_rate_pct for a stay / negotiate / switch verdict.',
		schema: z.object({
			volume: z.string().optional().describe('Monthly card volume. Alias monthly_card_volume.'),
			ticket: z.string().optional().describe('Average ticket. Alias average_ticket.'),
			country: z.string().optional().describe('CA or US. A Canadian province is read as CA.'),
			currency: z.string().optional().describe('CAD or USD. Used when country is omitted.'),
			current_provider: z.string().optional(),
			current_monthly_software: z.string().optional(),
			current_effective_rate_pct: z.string().optional(),
			ref: z.string().optional().describe('Optional publisher attribution.'),
		}),
	},
);

async function main() {
	const rebate = await rebateCheck.invoke({ province: 'NS', ref: 'langchain-demo' });
	const internet = await compareInternet.invoke({ province: 'NS', ref: 'langchain-demo' });
	const pos = await posCompare.invoke({
		volume: '40000',
		ticket: '15',
		country: 'CA',
		current_provider: 'Square',
		current_monthly_software: '180',
		current_effective_rate_pct: '3.2',
		ref: 'langchain-demo',
	});

	console.log(
		JSON.stringify(
			{
				rebate: { ok: rebate.ok, province: rebate.province, status: rebate.status, receipt: rebate.decision_receipt_url },
				internet: { ok: internet.ok, province: internet.province, providers: internet.providers?.length },
				pos: { ok: pos.ok, tool: pos.tool, verdict: pos.verdict, receipt: pos.decision_receipt_url },
			},
			null,
			2,
		),
	);
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
