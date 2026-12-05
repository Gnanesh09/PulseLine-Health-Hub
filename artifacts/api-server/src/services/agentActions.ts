import { agentActionsTable, db, type AgentActionRow } from "@workspace/db";
import { and, eq, gt, sql } from "drizzle-orm";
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

type NewAction = typeof agentActionsTable.$inferInsert;

/**
 * Create a pending approval, unless the identical suggestion (same tool, title and
 * arguments) is already waiting for this patient from the last day. Repeated calls or chats
 * about the same symptom then show one card instead of a pile of copies.
 */
export async function createPendingAction(values: NewAction): Promise<AgentActionRow> {
  const since = new Date(Date.now() - 24 * 3600_000);
  const [existing] = await db
    .select()
    .from(agentActionsTable)
    .where(
      and(
        eq(agentActionsTable.userId, values.userId),
        eq(agentActionsTable.tool, values.tool),
        eq(agentActionsTable.title, values.title),
        // Same arguments too (jsonb equality ignores key order): two bookings with the same
        // title but a different hospital or time are different requests.
        sql`${agentActionsTable.args} = ${JSON.stringify(values.args ?? {})}::jsonb`,
        eq(agentActionsTable.status, "pending"),
        gt(agentActionsTable.createdAt, since),
      ),
    )
    .limit(1);
  if (existing) return existing;
  const [row] = await db.insert(agentActionsTable).values(values).returning();
  return row!;
}
