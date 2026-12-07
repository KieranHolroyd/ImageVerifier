import { Dexie, type EntityTable } from "dexie"

import { DEFAULT_MODELS } from "@/lib/default-models"
import type {
  Chat,
  Message,
  MessageInput,
  ModelConfig,
  ModelFile,
  RunResult,
} from "@/lib/types"

export class ClassifierDB extends Dexie {
  models!: EntityTable<ModelConfig, "id">
  chats!: EntityTable<Chat, "id">
  messages!: EntityTable<Message, "id">
  modelFiles!: EntityTable<ModelFile, "key">

  // The database keeps its pre-rename name so existing history survives.
  constructor(name = "openwebui-classifier") {
    super(name)
    this.version(1).stores({
      models: "id, createdAt",
      chats: "id, updatedAt",
      messages: "id, chatId, [chatId+createdAt]",
      modelFiles: "key, modelId",
    })
    // v2: image verification only. Text models and text messages are dropped,
    // seeded models gain categories/failing labels, new seeds are added.
    this.version(2)
      .stores({})
      .upgrade(async (tx) => {
        const models = tx.table("models")
        await models
          .filter((m: { task: string }) => m.task !== "image-classification")
          .delete()
        for (const seed of DEFAULT_MODELS) {
          const existing = await models.get(seed.id)
          if (existing)
            await models.update(seed.id, {
              name: seed.name,
              category: seed.category,
              failLabels: seed.failLabels,
            })
          else await models.add(seed)
        }
        await tx
          .table("messages")
          .filter((m: { input: { kind: string } }) => m.input.kind !== "image")
          .delete()
        const imageModels = new Set(
          (await models.toArray()).map((m: ModelConfig) => m.id)
        )
        await tx
          .table("chats")
          .toCollection()
          .modify((chat: Chat) => {
            chat.modelIds = chat.modelIds.filter((id) => imageModels.has(id))
          })
      })
    this.on("populate", (tx) => {
      tx.table("models").bulkAdd(DEFAULT_MODELS)
    })
  }
}

export const db = new ClassifierDB()

export const newId = () => crypto.randomUUID()

export const UNTITLED = "New verification"

export function titleFor(input: MessageInput): string {
  const oneLine = input.name.replace(/\s+/g, " ").trim()
  return oneLine.length > 48
    ? `${oneLine.slice(0, 47).trimEnd()}…`
    : oneLine || UNTITLED
}

export async function createChat(modelIds: string[], title = UNTITLED) {
  const now = Date.now()
  const chat: Chat = {
    id: newId(),
    title,
    modelIds,
    createdAt: now,
    updatedAt: now,
  }
  await db.chats.add(chat)
  return chat
}

export async function deleteChat(chatId: string) {
  await db.transaction("rw", db.chats, db.messages, async () => {
    await db.messages.where("chatId").equals(chatId).delete()
    await db.chats.delete(chatId)
  })
}

export async function addMessage(
  chatId: string,
  input: MessageInput,
  models: ModelConfig[]
): Promise<Message> {
  const message: Message = {
    id: newId(),
    chatId,
    createdAt: Date.now(),
    input,
    results: models.map((m) => ({
      modelId: m.id,
      modelName: m.name,
      status: "pending",
    })),
  }
  await db.transaction("rw", db.messages, db.chats, async () => {
    await db.messages.add(message)
    const chat = await db.chats.get(chatId)
    if (chat) {
      await db.chats.update(chatId, {
        updatedAt: message.createdAt,
        title: chat.title === UNTITLED ? titleFor(input) : chat.title,
      })
    }
  })
  return message
}

/** Discard a message's results and queue the given detectors from scratch. */
export async function resetResults(messageId: string, models: ModelConfig[]) {
  await db.messages.update(messageId, {
    results: models.map((m): RunResult => ({
      modelId: m.id,
      modelName: m.name,
      status: "pending",
    })),
  })
}

/** Queue detectors that haven't run on a message yet. */
export async function addPendingResults(
  messageId: string,
  models: ModelConfig[]
) {
  await db.transaction("rw", db.messages, async () => {
    const message = await db.messages.get(messageId)
    if (!message) return
    const have = new Set(message.results.map((r) => r.modelId))
    const added = models
      .filter((m) => !have.has(m.id))
      .map((m): RunResult => ({
        modelId: m.id,
        modelName: m.name,
        status: "pending",
      }))
    if (added.length)
      await db.messages.update(messageId, {
        results: [...message.results, ...added],
      })
  })
}

export async function updateResult(
  messageId: string,
  modelId: string,
  patch: Partial<RunResult>
) {
  await db.transaction("rw", db.messages, async () => {
    const message = await db.messages.get(messageId)
    if (!message) return
    const results = message.results.map((r) =>
      r.modelId === modelId ? { ...r, ...patch } : r
    )
    await db.messages.update(messageId, { results })
  })
}

export async function saveLocalModel(
  config: ModelConfig,
  files: { path: string; blob: Blob }[]
) {
  await db.transaction("rw", db.models, db.modelFiles, async () => {
    await db.models.put(config)
    await db.modelFiles.where("modelId").equals(config.id).delete()
    await db.modelFiles.bulkAdd(
      files.map((f) => ({
        key: `${config.id}/${f.path}`,
        modelId: config.id,
        path: f.path,
        blob: f.blob,
      }))
    )
  })
}

export async function deleteModel(modelId: string) {
  await db.transaction("rw", db.models, db.modelFiles, db.chats, async () => {
    await db.modelFiles.where("modelId").equals(modelId).delete()
    await db.models.delete(modelId)
    await db.chats.toCollection().modify((chat) => {
      chat.modelIds = chat.modelIds.filter((id) => id !== modelId)
    })
  })
}
