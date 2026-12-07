import { detectDtypes } from "@/lib/dtypes"
import type { ModelDtype, ModelTask } from "@/lib/types"

const HF_API = "https://huggingface.co/api"

export const SUPPORTED_TASKS: ModelTask[] = [
  "image-classification",
  "text-classification",
]

export interface HubSearchResult {
  id: string
  task?: string
  downloads: number
  likes: number
}

export interface HubModelInfo {
  id: string
  task: ModelTask | null
  dtypes: ModelDtype[]
  hasConfig: boolean
}

interface RawSearchItem {
  id: string
  pipeline_tag?: string
  downloads?: number
  likes?: number
}

interface RawModelInfo {
  id: string
  pipeline_tag?: string
  siblings?: { rfilename: string }[]
}

export function isSupportedTask(task: unknown): task is ModelTask {
  return SUPPORTED_TASKS.includes(task as ModelTask)
}

export function parseSearchResults(raw: RawSearchItem[]): HubSearchResult[] {
  return raw.map((m) => ({
    id: m.id,
    task: m.pipeline_tag,
    downloads: m.downloads ?? 0,
    likes: m.likes ?? 0,
  }))
}

export function parseModelInfo(raw: RawModelInfo): HubModelInfo {
  const files = (raw.siblings ?? []).map((s) => s.rfilename)
  return {
    id: raw.id,
    task: isSupportedTask(raw.pipeline_tag) ? raw.pipeline_tag : null,
    dtypes: detectDtypes(files),
    hasConfig: files.includes("config.json"),
  }
}

/** Search transformers.js-compatible classifiers on the Hub. */
export async function searchHubModels(
  query: string,
  task: ModelTask,
  signal?: AbortSignal
): Promise<HubSearchResult[]> {
  const params = new URLSearchParams({
    filter: "transformers.js",
    pipeline_tag: task,
    sort: "downloads",
    limit: "20",
  })
  if (query.trim()) params.set("search", query.trim())
  const res = await fetch(`${HF_API}/models?${params}`, { signal })
  if (!res.ok) throw new Error(`Hub search failed (${res.status})`)
  return parseSearchResults(await res.json())
}

export async function fetchHubModelInfo(
  repo: string,
  signal?: AbortSignal
): Promise<HubModelInfo> {
  const res = await fetch(`${HF_API}/models/${repo}`, { signal })
  if (res.status === 401 || res.status === 404)
    throw new Error(`Model "${repo}" not found (or it is private/gated)`)
  if (!res.ok) throw new Error(`Hub lookup failed (${res.status})`)
  return parseModelInfo(await res.json())
}
