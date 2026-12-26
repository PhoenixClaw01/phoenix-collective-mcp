/**
 * Connect to the live Phoenix Collective MCP at
 * https://phoenix-collective.app/api/mcp
 *
 *   npm install ai @ai-sdk/mcp
 *   npx tsx examples/vercel-ai-sdk/index.ts
 *
 * Current @ai-sdk/mcp exports createMCPClient. Older releases used
 * experimental_createMCPClient for the same HTTP transport.
 */

import { createMCPClient } from '@ai-sdk/mcp';

const MCP_URL = 'https://phoenix-collective.app/api/mcp';

async function listToolsOverHttp() {
	const response = await fetch(MCP_URL, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			accept: 'application/json, text/event-stream',
		},
		body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
	});
	const text = await response.text();
	const dataLine = text.split('\n').find((line) => line.startsWith('data: '));
	const payload = JSON.parse(dataLine ? dataLine.slice(6) : text);
	return payload.result?.tools ?? [];
}

async function main() {
	const mcpClient = await createMCPClient({
		transport: {
			type: 'http',
			url: MCP_URL,
		},
	});

	try {
		const tools = await mcpClient.tools();
		console.log('MCP tools from', MCP_URL);
		console.log(Object.keys(tools).sort().join('\n'));
	} finally {
		await mcpClient.close();
	}

	const listed = await listToolsOverHttp();
	console.log(`HTTP tools/list returned ${listed.length} tools`);
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
