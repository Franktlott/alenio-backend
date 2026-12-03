import { randomUUID } from "crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  publishDmMessageCreated,
  publishUserInboxUpdated,
} from "./realtime-hub";

type Db = PrismaClient | Prisma.TransactionClient;

/** Centered system notice in a DM/group/workspace conversation. */
export async function postConversationSystemMessage(input: {
  db: Db;
  conversationId: string;
  actorUserId: string;
  content: string;
}): Promise<void> {
  const message = await input.db.directMessage.create({
    data: {
      id: randomUUID(),
      conversationId: input.conversationId,
      senderId: input.actorUserId,
      content: input.content,
      mediaType: "system",
    },
    include: {
      sender: { select: { id: true, name: true, email: true, image: true } },
      reactions: true,
    },
  });

  await input.db.conversation.update({
    where: { id: input.conversationId },
    data: { updatedAt: new Date() },
  });

  publishDmMessageCreated({
    conversationId: input.conversationId,
    message,
  });

  const audience = await input.db.conversationParticipant.findMany({
    where: { conversationId: input.conversationId, hiddenAt: null },
    select: { userId: true },
  });
  publishUserInboxUpdated(
    audience.map((row) => row.userId),
    { kind: "dm", conversationId: input.conversationId },
  );
}
