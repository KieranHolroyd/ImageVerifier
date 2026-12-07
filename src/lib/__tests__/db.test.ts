import "fake-indexeddb/auto"
import { Dexie } from "dexie"
import { describe, expect, it } from "vitest"

import { DEFAULT_MODELS } from "@/lib/default-models"
import {
  addMessage,
  ClassifierDB,
  createChat,
  db,
  deleteChat,
  resetResults,
  updateResult,
} from "@/lib/db"

const image = (name: string) => ({
  kind: "image" as const,
  blob: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
  name,
})

describe("db", () => {
  it("seeds the default models on first open", async () => {
    const ids = (await db.models.orderBy("createdAt").toArray()).map(
      (m) => m.id
    )
    expect(ids).toEqual(DEFAULT_MODELS.map((m) => m.id))
  })

  it("titles a verification from its first image and tracks per-model results", async () => {
    const [model] = DEFAULT_MODELS
    const chat = await createChat([model.id])
    const message = await addMessage(
      chat.id,
      image(
        "  a fairly long file name that should be truncated for the sidebar.png "
      ),
      [model]
    )
    expect((await db.chats.get(chat.id))?.title).toBe(
      "a fairly long file name that should be truncate…"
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

  it("resets a message to pending results for the given detectors", async () => {
    const [a, b] = DEFAULT_MODELS
    const chat = await createChat([a.id])
    const message = await addMessage(chat.id, image("x.png"), [a])
    await updateResult(message.id, a.id, {
      status: "done",
      labels: [{ label: "nsfw", score: 0.9 }],
    })
    await resetResults(message.id, [b])
    expect((await db.messages.get(message.id))?.results).toEqual([
      { modelId: b.id, modelName: b.name, status: "pending" },
    ])
  })

  it("migrates a v1 database to image verification", async () => {
    const name = "migration-test"
    const v1 = new Dexie(name)
    v1.version(1).stores({
      models: "id, createdAt",
      chats: "id, updatedAt",
      messages: "id, chatId, [chatId+createdAt]",
      modelFiles: "key, modelId",
    })
    await v1.table("models").bulkAdd([
      {
        ...DEFAULT_MODELS[0],
        name: "Falconsai NSFW (int8)",
        category: undefined,
        failLabels: undefined,
      },
      { id: "toxic-bert-int8", task: "text-classification", createdAt: 2 },
    ])
    await v1.table("chats").add({
      id: "c1",
      title: "hi",
      modelIds: ["falconsai-nsfw-int8", "toxic-bert-int8"],
      createdAt: 0,
      updatedAt: 0,
    })
    await v1.table("messages").bulkAdd([
      {
        id: "m1",
        chatId: "c1",
        createdAt: 0,
        input: { kind: "text", text: "hi" },
        results: [],
      },
      {
        id: "m2",
        chatId: "c1",
        createdAt: 1,
        input: image("a.png"),
        results: [],
      },
    ])
    v1.close()

    const v2 = new ClassifierDB(name)
    const models = await v2.models.orderBy("createdAt").toArray()
    expect(models.map((m) => m.id)).toEqual(DEFAULT_MODELS.map((m) => m.id))
    expect(models[0]).toMatchObject({
      name: "Falconsai NSFW",
      category: "safety",
      failLabels: ["nsfw"],
    })
    expect((await v2.messages.toArray()).map((m) => m.id)).toEqual(["m2"])
    expect((await v2.chats.get("c1"))?.modelIds).toEqual([
      "falconsai-nsfw-int8",
    ])
    v2.close()
  })
})
