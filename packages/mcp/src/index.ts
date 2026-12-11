import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { prisma } from "@eih/database";

const server = new McpServer({ name: "eih-mcp", version: "0.1.0" });

server.tool("get_repositories", "List repositories", {}, async () => {
  const repos = await prisma.repository.findMany();
  return { content: [{ type: "text", text: JSON.stringify(repos) }] };
});

server.tool("get_organization_overview", "Org overview", {}, async () => {
  const orgs = await prisma.organization.findMany();
  const repos = await prisma.repository.count();
  return { content: [{ type: "text", text: JSON.stringify({ orgs, repos }) }] };
});

const transport = new StdioServerTransport();
await server.connect(transport);
