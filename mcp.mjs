// SPDX-License-Identifier: Apache-2.0
// A local, sequential MCP client. There is no socket or model call.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';

export async function withServer(config, env, fn) {
  const bin = fileURLToPath(new URL('./node_modules/@knolo/mcp/bin/knolo-mcp.mjs', import.meta.url));
  const child = spawn(process.execPath, [bin, '--config', config],
    {cwd: env.HOME, env, stdio: ['pipe', 'pipe', 'inherit']});
  const closed = once(child, 'close');
  const lines = createInterface({input: child.stdout, crlfDelay: Infinity});
  const iterator = lines[Symbol.asyncIterator]();
  let id = 0;
  const send = data => child.stdin.write(JSON.stringify({jsonrpc: '2.0', ...data}) + '\n');
  async function rpc(method, params) {
    const request = ++id;
    const timeout = setTimeout(() => child.kill(), 15000);
    try {
      send({id: request, method, params});
      for (;;) {
        const {value, done} = await iterator.next();
        if (done) throw new Error('MCP exited before answering ' + method);
        const reply = JSON.parse(value);
        if (reply.id !== request) continue;
        if (reply.error) throw new Error(JSON.stringify(reply.error));
        return reply.result;
      }
    } finally { clearTimeout(timeout); }
  }
  try {
    await rpc('initialize', {protocolVersion: '2025-11-25', capabilities: {},
      clientInfo: {name: 'span-ceiling', version: '1.0.0'}});
    send({method: 'notifications/initialized'});
    return await fn(async (name, args) => {
      const r = await rpc('tools/call', {name, arguments: args});
      if (r.isError) throw new Error(r.content?.[0]?.text || name + ' failed');
      return r.structuredContent ?? JSON.parse(r.content[0].text);
    });
  } finally {
    lines.close();
    child.stdin.end();
    const timer = setTimeout(() => child.kill(), 1800);
    try { await closed; } finally { clearTimeout(timer); }
  }
}
