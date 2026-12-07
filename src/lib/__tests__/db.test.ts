import "fake-indexeddb/auto"
import { describe, expect, it } from "vitest"

import { DEFAULT_MODELS } from "@/lib/default-models"
import { addMessage, createChat, db, deleteChat, updateResult } from "@/lib/db"

describe("db", () => {
  it("seeds the default models on first open", async () => {
    const ids = (await db.models.orderBy("createdAt").toArray()).map(
      (m) => m.id
    )
    expect(ids).toEqual(DEFAULT_MODELS.map((m) => m.id))
  })

  it("titles a chat from its first message and tracks per-model results", async () => {
    const [model] = DEFAULT_MODELS
    const chat = await createChat([model.id])
    const message = await addMessage(
      chat.id,
      {
        kind: "text",
        text: "  a fairly long message that should be truncated for the sidebar  ",
      },
      [model]
    )
    expect((await db.chats.get(chat.id))?.title).toBe(
      "a fairly long message that should be truncated…"
    )
    expect(message.results).toEqual([
      { modelId: model.id, modelName: model.name, status: "pending" },
    ])

    await updateResult(message.id, model.id, {
      status: "done",
      labels: [{ label: "nsfw", score: 0.9 }],
    })
    expect((await db.messages.get(message.id))?.results[0].status).toBe("done")

    await deleteChat(chat.id)
    expect(await db.messages.where("chatId").equals(chat.id).count()).toBe(0)
  })
})
