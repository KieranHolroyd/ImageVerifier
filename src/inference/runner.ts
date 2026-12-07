import { inference } from "@/inference/client"
import {
  addMessage,
  addPendingResults,
  resetResults,
  updateResult,
} from "@/lib/db"
import { missingDetectors } from "@/lib/detectors"
import type { Message, MessageInput, ModelConfig } from "@/lib/types"

async function runDetectors(message: Message, models: ModelConfig[]) {
  for (const model of models) {
    await updateResult(message.id, model.id, { status: "running" })
    try {
      const out = await inference.classify(model, {
        kind: "image",
        blob: message.input.blob,
        name: message.input.name,
      })
      await updateResult(message.id, model.id, {
        status: "done",
        labels: out.labels,
        inferenceMs: out.inferenceMs,
        loadMs: out.loadMs ?? undefined,
        dtype: model.dtype,
        device: model.device,
        error: undefined,
      })
    } catch (err) {
      await updateResult(message.id, model.id, {
        status: "error",
        error: err instanceof Error ? err.message : String(err),
        dtype: model.dtype,
        device: model.device,
      })
    }
  }
}

/**
 * Persist each image, then run every enabled detector over it, writing each
 * result back as it lands so the verification view updates live.
 */
export async function verifyImages(
  chatId: string,
  inputs: MessageInput[],
  models: ModelConfig[]
) {
  const messages = []
  for (const input of inputs)
    messages.push(await addMessage(chatId, input, models))
  for (const message of messages) await runDetectors(message, models)
}

/** Run newly enabled detectors over images that were verified without them. */
export async function verifyMissing(
  messages: Message[],
  models: ModelConfig[]
) {
  const queue = messages
    .map((message) => ({ message, missing: missingDetectors(message, models) }))
    .filter((q) => q.missing.length > 0)
  for (const { message, missing } of queue)
    await addPendingResults(message.id, missing)
  for (const { message, missing } of queue) await runDetectors(message, missing)
}

/**
 * Redo every result: each image is re-verified from scratch with `models`
 * (results from detectors no longer in the set are dropped).
 */
export async function reverify(messages: Message[], models: ModelConfig[]) {
  for (const message of messages) await resetResults(message.id, models)
  for (const message of messages) await runDetectors(message, models)
}
