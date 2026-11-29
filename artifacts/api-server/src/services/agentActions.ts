import { agentActionsTable, db } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { HttpError, notFound } from "../lib/http";
import { executeTool, getTool } from "../ai/tools";

/**
 * Human-in-the-loop decision on a proposed agent action. Shared by the
 * approvals REST endpoint (tap) and the live voice call (spoken "yes").
 * Approving runs the tool as the patient who owns the action.
 */
export async function decideAgentAction(actionId: number, userId: number, decision: "approve" | "reject") {
  const [action] = await db
    .select()
    .from(agentActionsTable)
    .where(and(eq(agentActionsTable.id, actionId), eq(agentActionsTable.userId, userId)));
  if (!action) throw notFound("Action not found");
  if (action.status !== "pending") throw new HttpError(409, `This action was already ${action.status}`);
  if (decision === "reject") {
    // Same race rule as approval: only a still-pending action can be rejected.
    const [row] = await db
      .update(agentActionsTable)
      .set({ status: "rejected", decidedAt: new Date() })
      .where(and(eq(agentActionsTable.id, actionId), eq(agentActionsTable.status, "pending")))
      .returning();
    if (!row) throw new HttpError(409, "This action was already decided");
    return row;
  }
  if (!getTool(action.tool)) throw new HttpError(400, `Unknown tool ${action.tool}`);
  // Claim the action atomically so a tap and a spoken "yes" can't both run it.
  const [claimed] = await db
    .update(agentActionsTable)
    .set({ status: "approved", decidedAt: new Date() })
    .where(and(eq(agentActionsTable.id, actionId), eq(agentActionsTable.status, "pending")))
    .returning({ id: agentActionsTable.id });
  if (!claimed) throw new HttpError(409, "This action was already decided");
  try {
    const result = await executeTool(action.tool, { patientId: userId, actorId: userId }, action.args);
    const [row] = await db
      .update(agentActionsTable)
      .set({ status: "executed", result, decidedAt: new Date() })
      .where(eq(agentActionsTable.id, actionId))
      .returning();
    return row!;
  } catch (err) {
    const [row] = await db
      .update(agentActionsTable)
      .set({ status: "failed", result: err instanceof Error ? err.message : String(err), decidedAt: new Date() })
      .where(eq(agentActionsTable.id, actionId))
      .returning();
    return row!;
  }
}
