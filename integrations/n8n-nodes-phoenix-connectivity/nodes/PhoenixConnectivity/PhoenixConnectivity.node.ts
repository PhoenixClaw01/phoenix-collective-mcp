import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';

const BASE_URL = 'https://phoenix-collective.app';

const OPERATION_PATHS: Record<string, string> = {
	rebateCheck: '/api/v1/rebate-check',
	compareInternet: '/api/v1/compare-internet',
	posCompare: '/api/v1/pos-compare',
};

const OPERATION_PARAMS: Record<string, string[]> = {
	rebateCheck: ['province', 'town', 'postal', 'ref'],
	compareInternet: ['province', 'town', 'provider', 'ref'],
	posCompare: [
		'volume',
		'ticket',
		'country',
		'currency',
		'current_provider',
		'current_monthly_software',
		'current_effective_rate_pct',
		'ref',
	],
};

export function buildPhoenixUrl(operation: string, values: Record<string, unknown> = {}): string {
	const path = OPERATION_PATHS[operation];
	const params = OPERATION_PARAMS[operation];
	if (!path || !params) {
		throw new Error(`Unknown operation: ${operation}`);
	}

	const url = new URL(path, BASE_URL);
	for (const name of params) {
		const raw = values[name];
		if (raw === undefined || raw === null) continue;
		const text = String(raw).trim();
		if (!text) continue;
		url.searchParams.set(name, text);
	}
	return url.toString();
}

export class PhoenixConnectivity implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Phoenix Connectivity',
		name: 'phoenixConnectivity',
		icon: 'file:phoenix.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description:
			'Call the public Phoenix Collective JSON API for Canadian rural internet rebates, sourced ISP comparison, and POS switching. No sign-in.',
		defaults: {
			name: 'Phoenix Connectivity',
		},
		inputs: ['main'],
		outputs: ['main'],
		usableAsTool: true,
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Check Canadian Rural Internet Rebates',
						value: 'rebateCheck',
						action: 'Check Canadian rural internet rebates',
						description: 'GET /api/v1/rebate-check — provincial rebate status and Connecting Families',
					},
					{
						name: 'Compare Rural Canadian Internet',
						value: 'compareInternet',
						action: 'Compare rural Canadian internet',
						description: 'GET /api/v1/compare-internet — sourced ISP comparison for a province or town',
					},
					{
						name: 'Compare Restaurant / Retail POS Switching',
						value: 'posCompare',
						action: 'Compare restaurant and retail POS switching',
						description: 'GET /api/v1/pos-compare — 3-year POS cost comparison for Canada or the US',
					},
				],
				default: 'rebateCheck',
			},
			{
				displayName: 'Province',
				name: 'province',
				type: 'string',
				default: '',
				placeholder: 'NS',
				description: 'Province or territory code or name, e.g. NS or Nova Scotia.',
				displayOptions: {
					show: {
						operation: ['rebateCheck', 'compareInternet'],
					},
				},
			},
			{
				displayName: 'Town',
				name: 'town',
				type: 'string',
				default: '',
				placeholder: 'Kentville',
				description:
					'Published Canadian town name. Used to resolve province when province is omitted.',
				displayOptions: {
					show: {
						operation: ['rebateCheck', 'compareInternet'],
					},
				},
			},
			{
				displayName: 'Postal',
				name: 'postal',
				type: 'string',
				default: '',
				placeholder: 'B4N 1A1',
				description: 'Canadian postal code. First letter maps to a province. Not an address check.',
				displayOptions: {
					show: {
						operation: ['rebateCheck'],
					},
				},
			},
			{
				displayName: 'Provider',
				name: 'provider',
				type: 'string',
				default: '',
				placeholder: 'telus',
				description: 'Published comparison slug, e.g. telus or starlink.',
				displayOptions: {
					show: {
						operation: ['compareInternet'],
					},
				},
			},
			{
				displayName: 'Volume',
				name: 'volume',
				type: 'string',
				default: '',
				placeholder: '40000',
				description: 'Monthly card volume. Alias monthly_card_volume. Defaults to 40000 when omitted.',
				displayOptions: {
					show: {
						operation: ['posCompare'],
					},
				},
			},
			{
				displayName: 'Ticket',
				name: 'ticket',
				type: 'string',
				default: '',
				placeholder: '15',
				description: 'Average ticket. Alias average_ticket. Defaults to 15 when omitted.',
				displayOptions: {
					show: {
						operation: ['posCompare'],
					},
				},
			},
			{
				displayName: 'Country',
				name: 'country',
				type: 'string',
				default: '',
				placeholder: 'CA',
				description: 'CA or US. A Canadian province is read as CA. Defaults to CA when omitted.',
				displayOptions: {
					show: {
						operation: ['posCompare'],
					},
				},
			},
			{
				displayName: 'Currency',
				name: 'currency',
				type: 'string',
				default: '',
				placeholder: 'CAD',
				description: 'CAD or USD. Used when country is omitted.',
				displayOptions: {
					show: {
						operation: ['posCompare'],
					},
				},
			},
			{
				displayName: 'Current Provider',
				name: 'current_provider',
				type: 'string',
				default: '',
				placeholder: 'Square',
				displayOptions: {
					show: {
						operation: ['posCompare'],
					},
				},
			},
			{
				displayName: 'Current Monthly Software',
				name: 'current_monthly_software',
				type: 'string',
				default: '',
				placeholder: '180',
				description:
					'Pass with current_effective_rate_pct for a stay / negotiate / switch verdict.',
				displayOptions: {
					show: {
						operation: ['posCompare'],
					},
				},
			},
			{
				displayName: 'Current Effective Rate Pct',
				name: 'current_effective_rate_pct',
				type: 'string',
				default: '',
				placeholder: '3.2',
				description:
					'Current effective processing rate as a percent, e.g. 3.2. A value of 0.032 is read as 3.2%.',
				displayOptions: {
					show: {
						operation: ['posCompare'],
					},
				},
			},
			{
				displayName: 'Ref',
				name: 'ref',
				type: 'string',
				default: '',
				placeholder: 'n8n-bookkeeper',
				description:
					'Optional publisher attribution. Echoed on hosted receipt and Phoenix action URLs. 1 to 64 letters, numbers, dots, underscores, or hyphens.',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			const operation = this.getNodeParameter('operation', i) as string;
			const values: Record<string, unknown> = {};
			for (const name of OPERATION_PARAMS[operation] ?? []) {
				values[name] = this.getNodeParameter(name, i, '');
			}

			const url = buildPhoenixUrl(operation, values);
			const response = await this.helpers.httpRequest({
				method: 'GET',
				url,
				json: true,
				headers: {
					Accept: 'application/json',
				},
			});

			returnData.push({
				json: response,
				pairedItem: { item: i },
			});
		}

		return [returnData];
	}
}
