#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { VERSION, createServer, optionsFromEnv } from "./server.js";

if (process.argv.includes("--version")) {
  console.log(VERSION);
  process.exit(0);
}

const { server, ready } = createServer(optionsFromEnv());
ready.then((reports) => {
  for (const r of reports) {
    // stderr only: stdout carries the MCP protocol.
    console.error(r.error ? `operator register: ${r.source}: ${r.error}` : `operator register: ${r.source}: ${r.licences} licences`);
  }
});
await server.connect(new StdioServerTransport());
