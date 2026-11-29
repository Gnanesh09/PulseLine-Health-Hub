import { Router, type IRouter } from "express";
import { agentActionsTable, db } from "@workspace/db";
import { currentUser, requireArea } from "../middlewares/session";
import { executeTool, getTool, TOOLS } from "../ai/tools";

/**
 * Model Context Protocol server (JSON-RPC 2.0 over Streamable HTTP, JSON
 * responses). Lets external agents — Claude Desktop, IDEs, other LangGraph
 * agents — use a patient's PulseLine tools with the patient's own token
 * (`Authorization: Bearer <token>` from /api/auth/login).
 *
 * Write tools are never executed directly over MCP: they become pending
 * approvals in the patient's app (human-in-the-loop), same as in-app AI.
 */
const router: IRouter = Router();

type RpcReq = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };

const PROTOCOL = "2025-06-18";

router.post("/mcp", requireArea("patient"), async (req, res): Promise<void> => {
  const user = currentUser(req);
  const body = req.body as RpcReq | RpcReq[];
  const batch = Array.isArray(body) ? body : [body];
  const out: unknown[] = [];

  for (const msg of batch) {
    const reply = (result: unknown) => msg.id !== undefined && out.push({ jsonrpc: "2.0", id: msg.id, result });
    const fail = (code: number, message: string) => msg.id !== undefined && out.push({ jsonrpc: "2.0", id: msg.id, error: { code, message } });
    try {
      switch (msg.method) {
        case "initialize":
          reply({
            protocolVersion: PROTOCOL,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: "pulseline", version: "0.1.0" },
            instructions: "PulseLine personal health tools. Write tools create approval requests the patient confirms in the app.",
          });
          break;
        case "notifications/initialized":
          break;
        case "ping":
          reply({});
          break;
        case "tools/list":
          reply({
            tools: TOOLS.filter((t) => t.audience === "patient").map((t) => ({
              name: t.name,
              description: t.description + (t.requiresApproval ? " (creates an approval request for the patient)" : ""),
              inputSchema: t.inputSchema,
              annotations: { readOnlyHint: !t.requiresApproval },
            })),
          });
          break;
        case "tools/call": {
          const name = String(msg.params?.name ?? "");
          const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
          const tool = getTool(name);
          if (!tool || tool.audience !== "patient") {
            fail(-32602, `Unknown tool: ${name}`);
            break;
          }
          if (tool.requiresApproval) {
            const [a] = await db
              .insert(agentActionsTable)
              .values({
                userId: user.id,
                tool: tool.name,
                title: tool.title ? tool.title(args) : tool.name,
                summary: "Requested by an external assistant via MCP",
                args,
                risk: tool.risk,
              })
              .returning();
            reply({ content: [{ type: "text", text: `Approval request #${a!.id} sent to the patient's PulseLine app.` }] });
          } else {
            const text = await executeTool(tool.name, { patientId: user.id, actorId: user.id }, args);
            reply({ content: [{ type: "text", text }] });
          }
          break;
        }
        default:
          fail(-32601, `Method not found: ${msg.method}`);
      }
    } catch (err) {
      fail(-32603, err instanceof Error ? err.message : String(err));
    }
  }

  if (!out.length) {
    res.status(202).end();
    return;
  }
  res.json(Array.isArray(body) ? out : out[0]);
});

export default router;
