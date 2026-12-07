import { useQuery } from "@tanstack/react-query"

import { db } from "@/lib/db"
import { fetchHubLabels, labelsFromConfig } from "@/lib/hf"
import type { ModelConfig } from "@/lib/types"

async function readLabels(
  model: ModelConfig,
  signal: AbortSignal
): Promise<string[]> {
  if (model.source.kind === "local") {
    const file = await db.modelFiles.get(`${model.id}/config.json`)
    return file ? labelsFromConfig(JSON.parse(await file.blob.text())) : []
  }
  if (model.source.kind === "api") return []
  return fetchHubLabels(model.source.repo, model.source.revision, signal)
}

const union = (a: string[], b: string[] = []) => [...new Set([...a, ...b])]

/** The model's class labels (from config.json id2label), in index order. */
export function useModelLabels(model: ModelConfig | undefined) {
  return useQuery({
    queryKey: ["model-labels", model?.id, model?.source, model?.knownLabels],
    enabled: !!model,
    staleTime: Infinity,
    // Plus labels seen in results or added by hand (APIs have no config).
    queryFn: async ({ signal }) =>
      union(await readLabels(model!, signal), model!.knownLabels),
  })
}
