import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import test from 'node:test';

const root = new URL('..', import.meta.url);
const json = async (path) => JSON.parse(await readFile(new URL(path, root), 'utf8'));

test('distribution metadata matches the package version with the hosted remote listed', async () => {
  const packageJson = await json('package.json');
  assert.match(packageJson.version, /^\d+\.\d+\.\d+$/);
  assert.equal((await json('.mcp/server.json')).version, packageJson.version);
  assert.deepEqual((await json('plugins/paydirt/.mcp.json')).mcpServers.paydirt, { type: 'http', url: 'https://mcp.paydirt.ai/mcp' });
  assert.equal((await json('plugins/paydirt/.claude-plugin/plugin.json')).version, packageJson.version);

  const { stdout } = await promisify(execFile)(process.execPath, ['scripts/validate-distribution.mjs'], { cwd: root });
  assert.match(stdout, /internally consistent/);
});
