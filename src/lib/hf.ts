import { detectDtypes } from "@/lib/dtypes"
import type { ModelDtype, ModelTask } from "@/lib/types"

const HF_API = "https://huggingface.co/api"

export const SUPPORTED_TASKS: ModelTask[] = ["image-classification"]

/** Where a Hub repo can run, from its files, library and tags. */
export interface HubCompatibility {
  /** transformers.js ONNX weights: runs in the browser. */
  onnx: boolean
  /** PyTorch weights for Transformers/timm: runs in the Python runtime. */
  python: boolean
  /** Needs the repo's own Python code (trust_remote_code). */
  customCode: boolean
  /** Why neither runtime can run it. */
  reason?: string
}

export interface HubSearchResult {
  id: string
  task?: string
  downloads: number
  likes: number
  library?: string
  gated: boolean
  compat: HubCompatibility
}

export interface HubModelInfo {
  id: string
  task: ModelTask | null
  dtypes: ModelDtype[]
  hasConfig: boolean
  library?: string
  gated: boolean
  compat: HubCompatibility
}

interface RawHubModel {
  id: string
  pipeline_tag?: string
  downloads?: number
  likes?: number
  library_name?: string
  tags?: string[]
  gated?: boolean | string
  siblings?: { rfilename: string }[]
  config?: { auto_map?: unknown; architectures?: unknown }
}
type RawSearchItem = RawHubModel
type RawModelInfo = RawHubModel

const PYTHON_LIBRARIES = ["transformers", "timm"]
const TRAINING_STATE = /^(optimizer|scheduler|rng_state|training_args)/

export function hubCompatibility(raw: RawHubModel): HubCompatibility {
  const files = (raw.siblings ?? []).map((s) => s.rfilename)
  const tags = raw.tags ?? []
  const hasConfig = files.includes("config.json")
  const onnx = hasConfig && detectDtypes(files).length > 0
  const weights = files.some(
    (f) =>
      !f.includes("/") &&
      !TRAINING_STATE.test(f) &&
      /\.(safetensors|bin|pth|pt|ckpt)$/.test(f)
  )
  const customCode = tags.includes("custom_code") || !!raw.config?.auto_map
  const library =
    raw.library_name ?? PYTHON_LIBRARIES.find((l) => tags.includes(l))
  const python =
    hasConfig &&
    weights &&
    (customCode || PYTHON_LIBRARIES.includes(library ?? ""))
  let reason: string | undefined
  if (!onnx && !python) {
    if (library && !PYTHON_LIBRARIES.includes(library))
      reason = `${library} models aren't supported`
    else if (!hasConfig) reason = "No config.json"
    else if (!weights) reason = "No PyTorch weights"
    else reason = "Unrecognised model format"
  }
  return { onnx, python, customCode, reason }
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
    library: m.library_name,
    gated: !!m.gated,
    compat: hubCompatibility(m),
  }))
}

export function parseModelInfo(raw: RawModelInfo): HubModelInfo {
  const files = (raw.siblings ?? []).map((s) => s.rfilename)
  return {
    id: raw.id,
    task: isSupportedTask(raw.pipeline_tag) ? raw.pipeline_tag : null,
    dtypes: detectDtypes(files),
    hasConfig: files.includes("config.json"),
    library: raw.library_name,
    gated: !!raw.gated,
    compat: hubCompatibility(raw),
  }
}

async function hubSearch(
  params: Record<string, string>,
  signal?: AbortSignal
): Promise<HubSearchResult[]> {
  const query = new URLSearchParams({
    pipeline_tag: "image-classification",
    sort: "downloads",
    full: "true",
    config: "true",
    ...params,
  })
  const res = await fetch(`${HF_API}/models?${query}`, { signal })
  if (!res.ok) throw new Error(`Hub search failed (${res.status})`)
  return parseSearchResults(await res.json())
}

/** Search every image classifier on the Hub, most downloaded first. */
export function searchHubModels(
  query: string,
  signal?: AbortSignal
): Promise<HubSearchResult[]> {
  return hubSearch(
    { limit: "30", ...(query.trim() ? { search: query.trim() } : {}) },
    signal
  )
}

/** Searches that together cover the Hub's image verification models. */
export const DISCOVER_QUERIES = [
  "nsfw",
  "porn",
  "explicit",
  "nudity",
  "safe",
  "violence",
  "gore",
  "weapon",
  "deepfake",
  "fake",
  "ai generated",
  "ai image",
  "ai-generated",
  "ai detector",
  "synthetic",
  "real vs",
  "ai vs human",
  "authentic",
  "manipulat",
]

/** Every model the discover searches find, deduplicated, by downloads. */
export async function discoverHubModels(
  signal?: AbortSignal
): Promise<HubSearchResult[]> {
  const pages = await Promise.all(
    DISCOVER_QUERIES.map((search) =>
      hubSearch({ search, limit: "100" }, signal).catch(() => [])
    )
  )
  const byId = new Map<string, HubSearchResult>()
  for (const m of pages.flat()) byId.set(m.id, m)
  return [...byId.values()].sort((a, b) => b.downloads - a.downloads)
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

/** Class labels from the repo's config.json, in index order. */
export async function fetchHubLabels(
  repo: string,
  revision = "main",
  signal?: AbortSignal
): Promise<string[]> {
  const res = await fetch(
    `https://huggingface.co/${repo}/resolve/${revision}/config.json`,
    { signal }
  )
  if (!res.ok) throw new Error(`config.json: HTTP ${res.status}`)
  return labelsFromConfig((await res.json()) as Record<string, unknown>)
}

/**
 * Labels from a config.json: Transformers' `id2label`, or timm's
 * `label_names` (top level or under `pretrained_cfg`).
 */
export function labelsFromConfig(config: {
  id2label?: unknown
  label_names?: unknown
  pretrained_cfg?: unknown
}): string[] {
  if (config.id2label && typeof config.id2label === "object") {
    return Object.entries(config.id2label as Record<string, unknown>)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([, label]) => String(label))
  }
  const names =
    config.label_names ??
    (config.pretrained_cfg as { label_names?: unknown } | undefined)
      ?.label_names
  return Array.isArray(names) ? names.map(String) : []
}
