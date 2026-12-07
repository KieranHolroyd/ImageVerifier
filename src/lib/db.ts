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

  constructor(name = "openwebui-classifier") {
    super(name)
    this.version(1).stores({
      models: "id, createdAt",
      chats: "id, updatedAt",
      messages: "id, chatId, [chatId+createdAt]",
      modelFiles: "key, modelId",
    })
    this.on("populate", (tx) => {
      tx.table("models").bulkAdd(DEFAULT_MODELS)
    })
  }
}

export const db = new ClassifierDB()

export const newId = () => crypto.randomUUID()

export function titleFor(input: MessageInput): string {
  const raw = input.kind === "text" ? input.text : input.name
  const oneLine = raw.replace(/\s+/g, " ").trim()
  return oneLine.length > 48
    ? `${oneLine.slice(0, 47).trimEnd()}…`
    : oneLine || "New chat"
}

export async function createChat(modelIds: string[], title = "New chat") {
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
        title: chat.title === "New chat" ? titleFor(input) : chat.title,
      })
    }
  })
  return message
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
