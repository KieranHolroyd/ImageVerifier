import {
  CloudIcon,
  ExternalLinkIcon,
  FlaskConicalIcon,
  ImageIcon,
  KeyRoundIcon,
  SettingsIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useRef, useState } from "react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { apiImage, callApi } from "@/inference/api-client"
import {
  API_PROVIDER_ORDER,
  API_PROVIDERS,
  type ApiProvider,
} from "@/lib/api-providers"
import { db, newId } from "@/lib/db"
import { fetchHubLabels } from "@/lib/hf"
import type {
  ApiConfig,
  ApiProviderId,
  LabelScore,
  ModelConfig,
} from "@/lib/types"
import { guessFailLabels } from "@/lib/verdict"

type Draft = Omit<ApiConfig, "secret" | "secretEncrypted"> & {
  name: string
  /** Typed key; empty while editing keeps the saved one. */
  key: string
}

function draftFor(model?: ModelConfig): Draft {
  if (model?.source.kind === "api") {
    const api: ApiConfig = { ...model.source.api }
    delete api.secret
    delete api.secretEncrypted
    return { ...api, name: model.name, key: "" }
  }
  return {
    provider: "openai",
    name: API_PROVIDERS.openai.name,
    key: "",
    ...API_PROVIDERS.openai.defaults,
  }
}

/** Encrypt a typed key with the OS keychain where there is one. */
async function sealSecret(
  plain: string
): Promise<Pick<ApiConfig, "secret" | "secretEncrypted">> {
  if (!plain) return {}
  const sealed = await window.desktop?.secrets.encrypt(plain)
  return sealed
    ? { secret: sealed, secretEncrypted: true }
    : { secret: plain, secretEncrypted: false }
}

async function toConfig(
  draft: Draft,
  existing?: ApiConfig
): Promise<ApiConfig> {
  const api: ApiConfig & Partial<Draft> = { ...draft }
  const key = draft.key
  delete api.name
  delete api.key
  const secret = key.trim()
    ? await sealSecret(key.trim())
    : existing && existing.provider === draft.provider
      ? { secret: existing.secret, secretEncrypted: existing.secretEncrypted }
      : {}
  return { ...api, ...secret }
}

/** A deterministic test image, so Test works without picking a file. */
function sampleImage(): Promise<Blob> {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext("2d")!
  const sky = ctx.createLinearGradient(0, 0, 0, 160)
  sky.addColorStop(0, "#5a96e6")
  sky.addColorStop(1, "#aad2f0")
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 256, 160)
  ctx.fillStyle = "#3c7a32"
  ctx.fillRect(0, 160, 256, 96)
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Canvas failed"))),
      "image/png"
    )
  )
}

function ProviderFields({
  provider,
  draft,
  editing,
  set,
}: {
  provider: ApiProvider
  draft: Draft
  editing: boolean
  set: (patch: Partial<Draft>) => void
}) {
  const f = provider.fields
  const text = (
    key: "endpoint" | "model" | "user",
    field: NonNullable<ApiProvider["fields"]["model"]>
  ) => (
    <Field key={key}>
      <FieldLabel htmlFor={`api-${key}`}>
        {field.label}
        {!field.required && (
          <span className="font-normal text-muted-foreground">(optional)</span>
        )}
      </FieldLabel>
      <Input
        id={`api-${key}`}
        value={draft[key] ?? ""}
        placeholder={field.placeholder}
        onChange={(e) => set({ [key]: e.target.value })}
        autoComplete="off"
        spellCheck={false}
      />
      {field.help && <FieldDescription>{field.help}</FieldDescription>}
    </Field>
  )
  return (
    <>
      {f.model && text("model", f.model)}
      {f.endpoint && text("endpoint", f.endpoint)}
      {f.user && text("user", f.user)}
      {f.secret && (
        <Field>
          <FieldLabel htmlFor="api-key">
            <KeyRoundIcon className="size-3.5" />
            {f.secret.label}
            {!f.secret.required && (
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            )}
          </FieldLabel>
          <Input
            id="api-key"
            type="password"
            value={draft.key}
            placeholder={
              editing ? "Saved. Type to replace it." : f.secret.placeholder
            }
            onChange={(e) => set({ key: e.target.value })}
            autoComplete="off"
          />
          {f.secret.help && (
            <FieldDescription>{f.secret.help}</FieldDescription>
          )}
        </Field>
      )}
      {provider.id === "custom" && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>Send the image as</FieldLabel>
              <Select
                value={draft.requestFormat ?? "multipart"}
                onValueChange={(v) =>
                  set({ requestFormat: v as Draft["requestFormat"] })
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="multipart">Multipart form file</SelectItem>
                  <SelectItem value="binary">Raw bytes (body)</SelectItem>
                  <SelectItem value="json-base64">JSON, base64</SelectItem>
                  <SelectItem value="json-data-url">JSON, data URL</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {draft.requestFormat !== "binary" && (
              <Field>
                <FieldLabel htmlFor="api-image-field">
                  Image field name
                </FieldLabel>
                <Input
                  id="api-image-field"
                  value={draft.imageField ?? ""}
                  placeholder="image"
                  onChange={(e) => set({ imageField: e.target.value })}
                />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="api-auth-header">Key header</FieldLabel>
              <Input
                id="api-auth-header"
                value={draft.authHeader ?? ""}
                placeholder="Authorization"
                onChange={(e) => set({ authHeader: e.target.value })}
              />
              <FieldDescription>
                Authorization sends <code>Bearer &lt;key&gt;</code>; any other
                header sends the key as is.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="api-result-path">Scores path</FieldLabel>
              <Input
                id="api-result-path"
                value={draft.resultPath ?? ""}
                placeholder="auto, or e.g. data.predictions"
                onChange={(e) => set({ resultPath: e.target.value })}
              />
              <FieldDescription>
                Found automatically: <code>[{"{label, score}"}]</code> lists,{" "}
                <code>{"{label: score}"}</code> maps, or any numbers in the
                response.
              </FieldDescription>
            </Field>
          </div>
        </>
      )}
    </>
  )
}

/**
 * Connect an external moderation / detection API as a detector, or edit one
 * (when `model` is given).
 */
export function ConnectApiDialog({ model }: { model?: ModelConfig }) {
  const editing = !!model
  const existing = model?.source.kind === "api" ? model.source.api : undefined
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>(() => draftFor(model))
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<
    { labels: LabelScore[]; ms: number } | { error: string } | null
  >(null)
  const file = useRef<HTMLInputElement>(null)

  const provider = API_PROVIDERS[draft.provider]
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }))
    setResult(null)
  }
  const missing = (["endpoint", "model", "user"] as const).some(
    (k) => provider.fields[k]?.required && !draft[k]?.trim()
  )
  const needsKey =
    provider.fields.secret?.required &&
    !draft.key.trim() &&
    !(existing?.secret && existing.provider === draft.provider)
  const plaintextWarning = !window.desktop

  async function test(blob?: Blob) {
    setTesting(true)
    setResult(null)
    try {
      const config = await toConfig(draft, existing)
      const image = await apiImage(blob ?? (await sampleImage()), "test.png")
      const { labels, inferenceMs } = await callApi(config, image)
      setResult({ labels, ms: inferenceMs })
    } catch (err) {
      setResult({ error: err instanceof Error ? err.message : String(err) })
    } finally {
      setTesting(false)
    }
  }

  async function save() {
    setSaving(true)
    try {
      const api = await toConfig(draft, existing)
      if (api.secret && !api.secretEncrypted && window.desktop)
        toast.warning(
          "No OS keychain is available, so the key is stored unencrypted."
        )
      const name = draft.name.trim() || provider.name
      const providerChanged = existing?.provider !== draft.provider
      let knownLabels = provider.labels
      let failLabels = provider.failLabels
      if (draft.provider === "huggingface" && draft.model) {
        // Serverless HF models: the repo's config names the labels.
        knownLabels = await fetchHubLabels(draft.model).catch(() => undefined)
        failLabels = knownLabels ? guessFailLabels(knownLabels) : undefined
      }
      if (model) {
        await db.models.update(model.id, {
          name,
          source: { kind: "api", api },
          ...(providerChanged
            ? { knownLabels, failLabels, category: undefined }
            : {}),
        })
        toast.success(`Updated ${name}`)
      } else {
        const config: ModelConfig = {
          id: newId(),
          name,
          task: "image-classification",
          source: { kind: "api", api },
          runtime: "api",
          dtype: "fp32",
          device: "cpu",
          topK: 100,
          availableDtypes: [],
          ...(provider.category !== "custom"
            ? { category: provider.category }
            : {}),
          ...(knownLabels?.length ? { knownLabels } : {}),
          ...(failLabels?.length ? { failLabels } : {}),
          createdAt: Date.now(),
        }
        await db.models.add(config)
        toast.success(`Connected ${name}`)
      }
      setOpen(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) {
          setDraft(draftFor(model))
          setResult(null)
        }
      }}
    >
      <DialogTrigger asChild>
        {editing ? (
          <Button variant="outline" size="sm">
            <SettingsIcon />
            Connection
          </Button>
        ) : (
          <Button variant="outline">
            <CloudIcon />
            Connect an API
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {editing ? `Edit ${model.name}` : "Connect an API"}
          </DialogTitle>
          <DialogDescription>
            Use a hosted moderation or AI-image detection API as a detector, so
            you can compare it with local models on the same images. Each image
            you verify is sent to the provider.
          </DialogDescription>
        </DialogHeader>

        <form
          id="connect-api"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
          className="max-h-[60vh] overflow-y-auto pr-1"
        >
          <FieldGroup>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel>Provider</FieldLabel>
                <Select
                  value={draft.provider}
                  onValueChange={(v) => {
                    const next = API_PROVIDERS[v as ApiProviderId]
                    setDraft((d) => ({
                      provider: next.id,
                      name:
                        d.name === API_PROVIDERS[d.provider].name
                          ? next.name
                          : d.name,
                      key: "",
                      ...next.defaults,
                    }))
                    setResult(null)
                  }}
                >
                  <SelectTrigger className="w-full" aria-label="Provider">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {API_PROVIDER_ORDER.map((id) => (
                      <SelectItem key={id} value={id}>
                        {API_PROVIDERS[id].name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="api-name">Display name</FieldLabel>
                <Input
                  id="api-name"
                  value={draft.name}
                  onChange={(e) => set({ name: e.target.value })}
                />
              </Field>
            </div>
            <FieldDescription>
              {provider.description}{" "}
              {provider.docsUrl && (
                <a
                  href={provider.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 underline underline-offset-4"
                >
                  Docs
                  <ExternalLinkIcon className="size-3" />
                </a>
              )}
            </FieldDescription>

            <ProviderFields
              provider={provider}
              draft={draft}
              editing={
                !!existing?.secret && existing.provider === draft.provider
              }
              set={set}
            />

            {plaintextWarning && provider.fields.secret && (
              <Alert>
                <TriangleAlertIcon />
                <AlertDescription>
                  In the browser, keys are stored unencrypted in this profile
                  and the API must allow cross-origin requests. The desktop app
                  encrypts keys with the OS keychain and has no CORS limits.
                </AlertDescription>
              </Alert>
            )}

            {result && "error" in result && (
              <Alert variant="destructive">
                <TriangleAlertIcon />
                <AlertDescription className="break-words">
                  {result.error}
                </AlertDescription>
              </Alert>
            )}
            {result && "labels" in result && (
              <div
                className="flex flex-col gap-1 rounded-md border p-3 text-sm"
                data-testid="api-test-result"
              >
                <span className="text-xs text-muted-foreground">
                  Connected in {Math.round(result.ms)} ms ·{" "}
                  {result.labels.length} scores
                </span>
                {result.labels.slice(0, 6).map((l) => (
                  <div key={l.label} className="flex justify-between gap-4">
                    <span className="truncate">{l.label}</span>
                    <span className="font-mono tabular-nums">
                      {(l.score * 100).toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </FieldGroup>
        </form>

        <DialogFooter className="sm:justify-between">
          <div className="flex gap-2">
            <input
              ref={file}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ""
                if (f) void test(f)
              }}
            />
            <Button
              variant="outline"
              disabled={testing || missing || needsKey}
              onClick={() => void test()}
            >
              {testing ? <Spinner /> : <FlaskConicalIcon />}
              Test
            </Button>
            <Button
              variant="ghost"
              disabled={testing || missing || needsKey}
              onClick={() => file.current?.click()}
            >
              <ImageIcon />
              Test with image…
            </Button>
          </div>
          <Button
            type="submit"
            form="connect-api"
            disabled={saving || missing || needsKey}
          >
            {saving && <Spinner />}
            {editing ? "Save" : "Add detector"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
