import { useLiveQuery } from "dexie-react-hooks"

import { db } from "@/lib/db"
import type { Chat, Message, ModelConfig } from "@/lib/types"

const EMPTY_MODELS: ModelConfig[] = []
const EMPTY_CHATS: Chat[] = []
const EMPTY_MESSAGES: Message[] = []

export function useModels() {
  return (
    useLiveQuery(() => db.models.orderBy("createdAt").toArray(), []) ??
    EMPTY_MODELS
  )
}

export function useChats() {
  return (
    useLiveQuery(() => db.chats.orderBy("updatedAt").reverse().toArray(), []) ??
    EMPTY_CHATS
  )
}

export function useChat(chatId: string) {
  return useLiveQuery(() => db.chats.get(chatId), [chatId])
}

export function useMessages(chatId: string) {
  return (
    useLiveQuery(
      () =>
        db.messages
          .where("[chatId+createdAt]")
          .between([chatId, 0], [chatId, Infinity])
          .toArray(),
      [chatId]
    ) ?? EMPTY_MESSAGES
  )
}

export function useModelFileStats(modelId: string) {
  return useLiveQuery(async () => {
    const files = await db.modelFiles.where("modelId").equals(modelId).toArray()
    return {
      count: files.length,
      bytes: files.reduce((s, f) => s + f.blob.size, 0),
    }
  }, [modelId])
}
