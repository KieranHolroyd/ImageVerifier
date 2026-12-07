import { inference } from "@/inference/client"
import { specFor } from "@/inference/protocol"
import { addMessage, updateResult } from "@/lib/db"
import type { MessageInput, ModelConfig } from "@/lib/types"

export function acceptsInput(model: ModelConfig, input: MessageInput) {
  return input.kind === "image"
    ? model.task === "image-classification"
    : model.task === "text-classification"
}

/**
 * Persist a message, then run every selected model over it, writing each
 * result back as it lands so the chat view updates live.
 */
export async function sendToModels(
  chatId: string,
  inputs: MessageInput[],
  models: ModelConfig[]
) {
  const messages = []
  for (const input of inputs)
    messages.push(await addMessage(chatId, input, models))

  for (const message of messages) {
    for (const model of models) {
      if (!acceptsInput(model, message.input)) {
        await updateResult(message.id, model.id, {
          status: "skipped",
          error:
            model.task === "image-classification"
              ? "Image model: send an image to test it."
              : "Text model: send text to test it.",
        })
        continue
      }
      await updateResult(message.id, model.id, { status: "running" })
      try {
        const input = message.input
        const out = await inference.classify(
          specFor(model),
          input.kind === "image"
            ? { kind: "image", blob: input.blob }
            : { kind: "text", text: input.text }
        )
        await updateResult(message.id, model.id, {
          status: "done",
          labels: out.labels,
          inferenceMs: out.inferenceMs,
          loadMs: out.loadMs ?? undefined,
          dtype: model.dtype,
          device: model.device,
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
}
