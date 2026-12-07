import { useQuery } from "@tanstack/react-query"

import { db } from "@/lib/db"
import type { ModelConfig } from "@/lib/types"

interface Config {
  id2label?: Record<string, string>
}

async function readConfig(
  model: ModelConfig,
  signal: AbortSignal
): Promise<Config> {
  if (model.source.kind === "local") {
    const file = await db.modelFiles.get(`${model.id}/config.json`)
    return file ? (JSON.parse(await file.blob.text()) as Config) : {}
  }
  const revision = model.source.revision ?? "main"
  const res = await fetch(
    `https://huggingface.co/${model.source.repo}/resolve/${revision}/config.json`,
    { signal }
  )
  if (!res.ok) throw new Error(`config.json: HTTP ${res.status}`)
  return (await res.json()) as Config
}

/** The model's class labels (from config.json id2label), in index order. */
export function useModelLabels(model: ModelConfig | undefined) {
  return useQuery({
    queryKey: ["model-labels", model?.id, model?.source],
    enabled: !!model,
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const config = await readConfig(model!, signal)
      return Object.entries(config.id2label ?? {})
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([, label]) => label)
    },
  })
}
