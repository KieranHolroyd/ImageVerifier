import type { Message, ModelConfig } from "@/lib/types"

/** Turn one detector on or off in a list of enabled ids, keeping model order. */
export function toggleDetector(
  value: string[],
  id: string,
  enabled: boolean,
  models: Pick<ModelConfig, "id">[]
): string[] {
  const next = new Set(value)
  if (enabled) next.add(id)
  else next.delete(id)
  return models.map((m) => m.id).filter((m) => next.has(m))
}

/** Detectors in `models` that have no result yet on a message. */
export function missingDetectors<M extends Pick<ModelConfig, "id">>(
  message: Pick<Message, "results">,
  models: M[]
): M[] {
  const have = new Set(message.results.map((r) => r.modelId))
  return models.filter((m) => !have.has(m.id))
}
