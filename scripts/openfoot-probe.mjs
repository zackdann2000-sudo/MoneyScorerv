#!/usr/bin/env node
// Probe do openfoot-mcp sem cliente MCP: sobe o servidor por stdio, faz initialize
// e chama uma tool. Uso:
//   node scripts/openfoot-probe.mjs                       # lista tools + health
//   node scripts/openfoot-probe.mjs openfoot_standings '{"league":"premier-league","season":"2025-26"}'
// Sem OPENFOOT_API_KEY no ambiente, tools que nao sao health devolvem missing_api_key.
import { spawn } from "node:child_process";

const ENTRY = "/data/data/com.termux/files/usr/lib/node_modules/openfoot-mcp/src/index.js";
const [, , toolName, argsJson] = process.argv;

const p = spawn(process.execPath, [ENTRY], { stdio: ["pipe", "pipe", "pipe"] });
let buf = "";
const send = (o) => p.stdin.write(JSON.stringify(o) + "\n");

p.stdout.on("data", (d) => {
  buf += d.toString();
  let nl;
  while ((nl = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    let j;
    try { j = JSON.parse(line); } catch { continue; }
    if (j.id === 1) {
      if (toolName) {
        send({ jsonrpc: "2.0", id: 2, method: "tools/call",
               params: { name: toolName, arguments: argsJson ? JSON.parse(argsJson) : {} } });
      } else {
        send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
      }
    }
    if (j.id === 2) {
      const out = j.result?.tools?.map((t) => t.name) ?? j.result?.content?.[0]?.text ?? j.error;
      console.log(typeof out === "string" ? out : JSON.stringify(out, null, 2));
      p.kill(); process.exit(0);
    }
  }
});
p.stderr.on("data", (d) => { const s = d.toString().trim(); if (s) console.error("[mcp]", s); });
send({ jsonrpc: "2.0", id: 1, method: "initialize",
       params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "probe", version: "1" } } });
setTimeout(() => { console.error("timeout"); p.kill(); process.exit(1); }, 40000);
