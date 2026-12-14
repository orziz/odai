// Stdio MCP endpoint. No event, management, directory or session override.
import { createInterface } from 'node:readline';
import { enabledFor, propose, proposalHelp } from './continuity-store.mjs';
import versions from './versions.json' with { type: 'json' };

const host = process.argv[2];
if (!['codex','claude'].includes(host)) throw new Error('Unsupported host');
const tool = {
  name:'odai_propose', description:proposalHelp,
  inputSchema:{ type:'object', additionalProperties:false, required:['ticket','proposal'],
    properties:{ticket:{type:'string'},proposal:{type:'object'}} },
};
function handle(method,params) {
  if (method === 'initialize') {
    const supported = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
    return {protocolVersion:supported.includes(params.protocolVersion) ? params.protocolVersion : supported[0],
      serverInfo:{name:'odai-continuity',version:versions.hookPlugin}, capabilities:{tools:{}}};
  }
  if (method === 'ping') return {};
  if (method === 'tools/list') {
    try { return {tools:enabledFor(process.cwd()) ? [tool] : []}; }
    catch { return {tools:[]}; }
  }
  if (method === 'tools/call' && params?.name === tool.name) {
    try {
      const {ticket,proposal} = params.arguments;
      const text = propose(process.cwd(),ticket,proposal,host);
      return {content:[{type:'text',text}]};
    } catch (error) {
      return {isError:true,content:[{type:'text',text:error instanceof Error ? error.message : 'Rejected'}]};
    }
  }
  return undefined;
}
for await (const line of createInterface({input:process.stdin})) {
  if (!line.trim()) continue;
  let id = null;
  try {
    const msg = JSON.parse(line);
    if (msg.id === undefined) continue;
    id = msg.id;
    const result = handle(msg.method,msg.params);
    console.log(JSON.stringify({jsonrpc:'2.0',id,result,
      error:result === undefined ? {code:-32601,message:'Unsupported method'} : undefined}));
  } catch {
    console.log(JSON.stringify({jsonrpc:'2.0',id,error:{code:-32600,message:'Invalid request'}}));
  }
}
