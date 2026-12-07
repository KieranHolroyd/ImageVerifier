import type { ApiRequest } from "@/lib/desktop-api"
import type {
  ApiConfig,
  ApiProviderId,
  LabelScore,
  ModelCategory,
} from "@/lib/types"

/** The image as each provider might want it. */
export interface ApiImage {
  bytes: ArrayBuffer
  type: string
  name: string
  base64: string
}

/** `{{secret}}` is swapped for the decrypted key where the request is sent. */
export const SECRET = "{{secret}}"

export interface ApiField {
  label: string
  placeholder?: string
  help?: string
  required?: boolean
}

export interface ApiProvider {
  id: ApiProviderId
  name: string
  description: string
  docsUrl: string
  category: ModelCategory
  /** Which ApiConfig fields the connect form shows. */
  fields: Partial<Record<"endpoint" | "model" | "user" | "secret", ApiField>>
  defaults?: Partial<ApiConfig>
  /** Labels known before the first call. */
  labels?: string[]
  /** Labels that fail by default; unset: guessed from the labels. */
  failLabels?: string[]
  build(config: ApiConfig, image: ApiImage): Omit<ApiRequest, "secret">
  parse(json: unknown, config: ApiConfig): LabelScore[]
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

const sorted = (labels: LabelScore[]) =>
  labels
    .filter((l) => Number.isFinite(l.score))
    .map((l) => ({ label: l.label, score: clamp01(l.score) }))
    .sort((a, b) => b.score - a.score)

const LABEL_KEYS = ["label", "class", "name", "category", "className", "tag"]
const SCORE_KEYS = ["score", "confidence", "probability", "prob", "value"]

function asPair(x: unknown): LabelScore | null {
  if (!isObject(x)) return null
  const label = LABEL_KEYS.map((k) => x[k]).find((v) => typeof v === "string")
  const score = SCORE_KEYS.map((k) => x[k]).find((v) => typeof v === "number")
  return typeof label === "string" && typeof score === "number"
    ? { label, score }
    : null
}

/** Numeric leaves as dot-path labels, e.g. `nudity.erotica`. */
export function flattenScores(
  value: unknown,
  skip: string[] = [],
  prefix = ""
): LabelScore[] {
  if (typeof value === "number")
    return prefix ? [{ label: prefix, score: value }] : []
  if (!isObject(value)) return []
  return Object.entries(value).flatMap(([k, v]) =>
    skip.includes(k)
      ? []
      : flattenScores(v, skip, prefix ? `${prefix}.${k}` : k)
  )
}

const PREFERRED_KEYS = [
  "predictions",
  "results",
  "result",
  "labels",
  "classes",
  "scores",
  "category_scores",
  "output",
  "outputs",
  "data",
]

function findPairs(value: unknown, depth = 0): LabelScore[] | null {
  if (depth > 6) return null
  if (Array.isArray(value)) {
    const pairs = value.map(asPair)
    if (pairs.length && pairs.every(Boolean)) return pairs as LabelScore[]
    for (const item of value) {
      const found = findPairs(item, depth + 1)
      if (found) return found
    }
    return null
  }
  if (!isObject(value)) return null
  const entries = Object.entries(value)
  const numeric = entries.filter(([, v]) => typeof v === "number")
  if (numeric.length >= 2 && numeric.length === entries.length)
    return numeric.map(([label, score]) => ({ label, score: score as number }))
  const keys = [
    ...PREFERRED_KEYS.filter((k) => k in value),
    ...Object.keys(value).filter((k) => !PREFERRED_KEYS.includes(k)),
  ]
  for (const k of keys) {
    const found = findPairs(value[k], depth + 1)
    if (found) return found
  }
  return null
}

/** Follow `a.b.0.c` into a JSON value. */
export function atPath(value: unknown, path: string): unknown {
  return path
    .split(".")
    .filter(Boolean)
    .reduce<unknown>(
      (v, key) =>
        Array.isArray(v) ? v[Number(key)] : isObject(v) ? v[key] : undefined,
      value
    )
}

/**
 * Scores from an arbitrary JSON response: `[{label, score}]`-like arrays
 * anywhere in it, else a `{label: score}` map, else every numeric leaf.
 */
export function extractScores(json: unknown, path?: string): LabelScore[] {
  const root = path ? atPath(json, path) : json
  return sorted(findPairs(root) ?? flattenScores(root))
}

const RISKY = [
  "nsfw",
  "porn",
  "hentai",
  "sexual",
  "sexy",
  "erotica",
  "nudity",
  "nude",
  "explicit",
  "suggestive",
  "gore",
  "blood",
  "violence",
  "violent",
  "weapon",
  "drug",
  "self_harm",
  "selfharm",
  "self-harm",
  "hate",
  "harassment",
  "minors",
  "ai_generated",
  "artificial",
  "deepfake",
  "fake",
  "synthetic",
]
const SAFE =
  /(^|[._/-])(none|safe|sfw|neutral|normal|real|human|not|no)([._/-]|$)/

/** Failing labels for an API's output: anything that names a harm. */
export function guessApiFailLabels(labels: string[]): string[] {
  return labels.filter((label) => {
    const l = label.toLowerCase()
    const leaf = l.split(".").pop() ?? l
    if (SAFE.test(leaf) || l.includes("context")) return false
    if (/(^|[._])(mildly|slightly)_/.test(leaf)) return false
    return RISKY.some((r) => leaf.includes(r))
  })
}

const bearer = { Authorization: `Bearer ${SECRET}` }
const dataUrl = (img: ApiImage) => `data:${img.type};base64,${img.base64}`
const json = (body: unknown) => ({
  kind: "text" as const,
  text: JSON.stringify(body),
})

const OPENAI_CATEGORIES = [
  "sexual",
  "sexual/minors",
  "violence",
  "violence/graphic",
  "self-harm",
  "self-harm/intent",
  "self-harm/instructions",
  "harassment",
  "harassment/threatening",
  "hate",
  "hate/threatening",
  "illicit",
  "illicit/violent",
]

const AZURE_CATEGORIES = ["Hate", "SelfHarm", "Sexual", "Violence"]

export const API_PROVIDERS: Record<ApiProviderId, ApiProvider> = {
  huggingface: {
    id: "huggingface",
    name: "Hugging Face Inference",
    description:
      "Any image-classification model on Hugging Face's serverless Inference Providers, or your own Inference Endpoint.",
    docsUrl: "https://huggingface.co/docs/inference-providers",
    category: "custom",
    fields: {
      model: {
        label: "Model",
        placeholder: "Falconsai/nsfw_image_detection",
        required: true,
      },
      endpoint: {
        label: "Endpoint URL",
        placeholder: "https://….endpoints.huggingface.cloud",
        help: "Optional: a dedicated Inference Endpoint instead of the serverless API.",
      },
      secret: { label: "Access token", placeholder: "hf_…", required: true },
    },
    build: (c, img) => ({
      url:
        c.endpoint?.trim() ||
        `https://router.huggingface.co/hf-inference/models/${c.model}`,
      method: "POST",
      headers: { ...bearer, Accept: "application/json" },
      body: { kind: "binary", data: img.bytes, type: img.type },
    }),
    parse: (j) => extractScores(j),
  },
  openai: {
    id: "openai",
    name: "OpenAI Moderation",
    description:
      "omni-moderation: sexual, violence and self-harm scores for images (free).",
    docsUrl: "https://platform.openai.com/docs/guides/moderation",
    category: "safety",
    fields: {
      model: { label: "Model", placeholder: "omni-moderation-latest" },
      secret: { label: "API key", placeholder: "sk-…", required: true },
    },
    defaults: { model: "omni-moderation-latest" },
    labels: OPENAI_CATEGORIES,
    failLabels: OPENAI_CATEGORIES,
    build: (c, img) => ({
      url: "https://api.openai.com/v1/moderations",
      method: "POST",
      headers: { ...bearer, "Content-Type": "application/json" },
      body: json({
        model: c.model || "omni-moderation-latest",
        input: [{ type: "image_url", image_url: { url: dataUrl(img) } }],
      }),
    }),
    parse: (j) => {
      const scores = atPath(j, "results.0.category_scores")
      return sorted(
        isObject(scores)
          ? Object.entries(scores)
              .filter(([, v]) => typeof v === "number")
              .map(([label, score]) => ({ label, score: score as number }))
          : []
      )
    },
  },
  sightengine: {
    id: "sightengine",
    name: "Sightengine",
    description:
      "Nudity, gore, weapons, AI-generated and deepfake detection. Pick models as a comma-separated list.",
    docsUrl: "https://sightengine.com/docs/getstarted",
    category: "safety",
    fields: {
      model: {
        label: "Models",
        placeholder: "nudity-2.1,genai",
        help: "e.g. nudity-2.1, gore-2.0, weapon, genai, deepfake",
        required: true,
      },
      user: { label: "API user", required: true },
      secret: { label: "API secret", required: true },
    },
    defaults: { model: "nudity-2.1,genai" },
    build: (c, img) => ({
      url: "https://api.sightengine.com/1.0/check.json",
      method: "POST",
      headers: {},
      body: {
        kind: "form",
        fields: [
          {
            name: "media",
            file: { data: img.bytes, filename: img.name, type: img.type },
          },
          { name: "models", value: c.model || "nudity-2.1,genai" },
          { name: "api_user", value: c.user ?? "" },
          { name: "api_secret", value: SECRET },
        ],
      },
    }),
    parse: (j) => {
      if (isObject(j) && j.status === "failure") {
        const err = j.error as { message?: string } | undefined
        throw new Error(err?.message ?? "Sightengine request failed")
      }
      return sorted(flattenScores(j, ["request", "media", "status", "error"]))
    },
  },
  azure: {
    id: "azure",
    name: "Azure AI Content Safety",
    description:
      "Hate, self-harm, sexual and violence severity (0–6, shown as 0–100%).",
    docsUrl:
      "https://learn.microsoft.com/azure/ai-services/content-safety/quickstart-image",
    category: "safety",
    fields: {
      endpoint: {
        label: "Resource endpoint",
        placeholder: "https://<resource>.cognitiveservices.azure.com",
        required: true,
      },
      secret: { label: "Key", required: true },
    },
    labels: AZURE_CATEGORIES,
    failLabels: AZURE_CATEGORIES,
    build: (c, img) => ({
      url: `${(c.endpoint ?? "").replace(/\/+$/, "")}/contentsafety/image:analyze?api-version=2024-09-01`,
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": SECRET,
        "Content-Type": "application/json",
      },
      body: json({
        image: { content: img.base64 },
        categories: AZURE_CATEGORIES,
        outputType: "FourSeverityLevels",
      }),
    }),
    parse: (j) => {
      const list = atPath(j, "categoriesAnalysis")
      return sorted(
        Array.isArray(list)
          ? list.flatMap((x) =>
              isObject(x) &&
              typeof x.category === "string" &&
              typeof x.severity === "number"
                ? [{ label: x.category, score: x.severity / 6 }]
                : []
            )
          : []
      )
    },
  },
  hive: {
    id: "hive",
    name: "Hive Moderation",
    description:
      "Hive's visual moderation or AI-generated media detection (synchronous v2 task API).",
    docsUrl: "https://docs.thehive.ai/docs/sync-vs-async-api",
    category: "safety",
    fields: {
      endpoint: {
        label: "Endpoint URL",
        placeholder: "https://api.thehive.ai/api/v2/task/sync",
      },
      secret: { label: "API key", required: true },
    },
    build: (c, img) => ({
      url: c.endpoint?.trim() || "https://api.thehive.ai/api/v2/task/sync",
      method: "POST",
      headers: { Authorization: `Token ${SECRET}`, Accept: "application/json" },
      body: {
        kind: "form",
        fields: [
          {
            name: "media",
            file: { data: img.bytes, filename: img.name, type: img.type },
          },
        ],
      },
    }),
    parse: (j) => {
      // status[0].response.output[0].classes: [{class, score}]
      const classes = atPath(j, "status.0.response.output.0.classes")
      return Array.isArray(classes) ? extractScores(classes) : extractScores(j)
    },
  },
  custom: {
    id: "custom",
    name: "Custom HTTP API",
    description:
      "Any endpoint that takes an image and returns label scores as JSON.",
    docsUrl: "",
    category: "custom",
    fields: {
      endpoint: {
        label: "Endpoint URL",
        placeholder: "https://example.com/classify",
        required: true,
      },
      secret: {
        label: "API key",
        help: "Optional. Sent in the auth header below.",
      },
    },
    defaults: {
      requestFormat: "multipart",
      imageField: "image",
      authHeader: "Authorization",
    },
    build: (c, img) => {
      const field = c.imageField || "image"
      const headers: Record<string, string> = { Accept: "application/json" }
      if (c.secret) {
        const header = c.authHeader || "Authorization"
        headers[header] =
          header.toLowerCase() === "authorization" ? `Bearer ${SECRET}` : SECRET
      }
      const url = c.endpoint ?? ""
      switch (c.requestFormat ?? "multipart") {
        case "binary":
          return {
            url,
            method: "POST",
            headers,
            body: { kind: "binary", data: img.bytes, type: img.type },
          }
        case "json-base64":
        case "json-data-url":
          return {
            url,
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: json({
              [field]:
                c.requestFormat === "json-base64" ? img.base64 : dataUrl(img),
            }),
          }
        default:
          return {
            url,
            method: "POST",
            headers,
            body: {
              kind: "form",
              fields: [
                {
                  name: field,
                  file: { data: img.bytes, filename: img.name, type: img.type },
                },
              ],
            },
          }
      }
    },
    parse: (j, c) => extractScores(j, c.resultPath),
  },
}

export const API_PROVIDER_ORDER: ApiProviderId[] = [
  "huggingface",
  "openai",
  "sightengine",
  "azure",
  "hive",
  "custom",
]

/** Short description of an API detector for lists. */
export function apiSummary(api: ApiConfig): string {
  const provider = API_PROVIDERS[api.provider]
  if (api.provider === "custom" || (api.endpoint && !api.model))
    return `${provider.name} · ${hostOf(api.endpoint)}`
  return api.model ? `${provider.name} · ${api.model}` : provider.name
}

function hostOf(url?: string) {
  try {
    return new URL(url ?? "").host
  } catch {
    return url ?? ""
  }
}

/** A readable message from an error response body. */
export function apiErrorMessage(text: string): string {
  try {
    const j = JSON.parse(text) as unknown
    const msg =
      atPath(j, "error.message") ??
      atPath(j, "error") ??
      atPath(j, "message") ??
      atPath(j, "detail")
    if (typeof msg === "string") return msg
  } catch {
    // not JSON
  }
  return text.replace(/\s+/g, " ").slice(0, 200)
}
