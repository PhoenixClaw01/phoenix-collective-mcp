const { copyFileSync, mkdirSync } = require('node:fs');
const { dirname, join } = require('node:path');

const root = join(__dirname, '..');
const files = [
	['nodes/PhoenixConnectivity/phoenix.svg', 'dist/nodes/PhoenixConnectivity/phoenix.svg'],
	['nodes/PhoenixConnectivity/PhoenixConnectivity.node.json', 'dist/nodes/PhoenixConnectivity/PhoenixConnectivity.node.json'],
];

for (const [from, to] of files) {
	const dest = join(root, to);
	mkdirSync(dirname(dest), { recursive: true });
	copyFileSync(join(root, from), dest);
}
