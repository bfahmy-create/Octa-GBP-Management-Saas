import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";

export async function audit(args: {
  workspaceId: string;
  actorId?: string | null;
  actorType?: "user" | "ai" | "system";
  action: string;
  entity: string;
  entityId?: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}) {
  await db.auditLog.create({
    data: {
      workspaceId: args.workspaceId,
      actorId: args.actorId ?? null,
      actorType: args.actorType ?? "user",
      action: args.action,
      entity: args.entity,
      entityId: args.entityId,
      before: args.before,
      after: args.after,
    },
  });
}
