import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import {
  CpuIcon,
  DatabaseIcon,
  MonitorIcon,
  Trash2Icon,
  ZapIcon,
} from "lucide-react"
import { toast } from "sonner"

import { PageHeader } from "@/components/page-header"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { useSettings } from "@/hooks/use-settings"
import { inference } from "@/inference/client"
import { PythonRuntimeCard } from "@/components/settings/python-runtime-card"
import { db } from "@/lib/db"
import { formatBytes, formatPercent } from "@/lib/format"

const REPO_URL = "https://github.com/KieranHolroyd/openwebui-classifier"

export const Route = createFileRoute("/settings")({ component: SettingsPage })

function useEnvironment() {
  return useQuery({
    queryKey: ["environment"],
    queryFn: async () => {
      const [{ crossOriginIsolated }, storage] = await Promise.all([
        inference.info(),
        navigator.storage?.estimate?.() ?? Promise.resolve(undefined),
      ])
      let webgpu: string | null = null
      if ("gpu" in navigator) {
        const gpu = (
          navigator as Navigator & {
            gpu: {
              requestAdapter(): Promise<{
                info?: { vendor?: string; architecture?: string }
              } | null>
            }
          }
        ).gpu
        const adapter = await gpu.requestAdapter().catch(() => null)
        webgpu = adapter
          ? [adapter.info?.vendor, adapter.info?.architecture]
              .filter(Boolean)
              .join(" ") || "available"
          : null
      }
      return {
        crossOriginIsolated,
        threads: navigator.hardwareConcurrency,
        webgpu,
        storage,
        electron: window.desktop ?? null,
      }
    },
  })
}

function SettingsPage() {
  const [settings, update] = useSettings()
  const env = useEnvironment()

  async function clearCaches() {
    await inference.unload()
    const keys = await caches.keys()
    await Promise.all(
      keys
        .filter((k) => k.startsWith("transformers"))
        .map((k) => caches.delete(k))
    )
    toast.success("Downloaded model weights cleared")
    void env.refetch()
  }

  async function clearHistory() {
    await db.transaction("rw", db.chats, db.messages, async () => {
      await db.messages.clear()
      await db.chats.clear()
    })
    toast.success("Verification history cleared")
    void env.refetch()
  }

  return (
    <>
      <PageHeader>
        <h1 className="font-medium">Policy & settings</h1>
      </PageHeader>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
          <Card>
            <CardHeader>
              <CardTitle>Verification policy</CardTitle>
              <CardDescription>
                Each detector scores an image by its highest failing label. At
                or above the fail threshold the image fails; between the review
                and fail thresholds it is sent to review. An image takes the
                worst verdict of its checks. Failing labels are set per model on
                the Models page.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field>
                  <div className="flex items-center justify-between">
                    <FieldTitle>Fail threshold</FieldTitle>
                    <span className="font-mono text-sm tabular-nums">
                      {formatPercent(settings.failThreshold, 0)}
                    </span>
                  </div>
                  <Slider
                    min={0.01}
                    max={1}
                    step={0.01}
                    value={[settings.failThreshold]}
                    onValueChange={([v]) =>
                      update({
                        failThreshold: v,
                        reviewThreshold: Math.min(settings.reviewThreshold, v),
                      })
                    }
                    aria-label="Fail threshold"
                  />
                </Field>
                <Field>
                  <div className="flex items-center justify-between">
                    <FieldTitle>Review threshold</FieldTitle>
                    <span className="font-mono text-sm tabular-nums">
                      {formatPercent(settings.reviewThreshold, 0)}
                    </span>
                  </div>
                  <Slider
                    min={0}
                    max={1}
                    step={0.01}
                    value={[settings.reviewThreshold]}
                    onValueChange={([v]) =>
                      update({
                        reviewThreshold: v,
                        failThreshold: Math.max(settings.failThreshold, v),
                      })
                    }
                    aria-label="Review threshold"
                  />
                  <FieldDescription>
                    Set it equal to the fail threshold to turn off the review
                    band.
                  </FieldDescription>
                </Field>
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor="blur-failed">
                      Blur failed images
                    </FieldLabel>
                    <FieldDescription>
                      Hide images that fail verification until you choose to
                      reveal them.
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id="blur-failed"
                    checked={settings.blurFailed}
                    onCheckedChange={(v) => update({ blurFailed: v })}
                  />
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Browser runtime</CardTitle>
              <CardDescription>
                What this browser/app gives ONNX Runtime Web.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Badge variant="outline" className="gap-1">
                <MonitorIcon />
                {env.data?.electron
                  ? `Electron ${env.data.electron.versions.electron ?? ""} · ${env.data.electron.platform}`
                  : "Web browser"}
              </Badge>
              <Badge
                variant={
                  env.data?.crossOriginIsolated ? "secondary" : "outline"
                }
                className="gap-1"
              >
                <CpuIcon />
                {env.data?.crossOriginIsolated
                  ? `Multi-threaded WASM (${env.data.threads} cores)`
                  : "Single-threaded WASM (page not cross-origin isolated)"}
              </Badge>
              <Badge
                variant={env.data?.webgpu ? "secondary" : "outline"}
                className="gap-1"
              >
                <ZapIcon />
                {env.data?.webgpu
                  ? `WebGPU: ${env.data.webgpu}`
                  : "WebGPU unavailable"}
              </Badge>
              {env.data && !env.data.webgpu && (
                <p className="basis-full text-xs text-muted-foreground">
                  {env.data.electron
                    ? "No usable GPU adapter was found. Check your GPU drivers (Vulkan on Linux)."
                    : /linux/i.test(navigator.userAgent)
                      ? "Chrome on Linux needs chrome://flags/#enable-unsafe-webgpu and #enable-vulkan, or use the desktop app, which enables them."
                      : "This browser has no WebGPU adapter. Models will run on WASM."}
                </p>
              )}
              {env.data?.storage?.usage !== undefined && (
                <Badge variant="outline" className="gap-1">
                  <DatabaseIcon />
                  {formatBytes(env.data.storage.usage)} used
                  {env.data.storage.quota
                    ? ` of ${formatBytes(env.data.storage.quota)}`
                    : ""}
                </Badge>
              )}
            </CardContent>
          </Card>

          <PythonRuntimeCard />

          <Card>
            <CardHeader>
              <CardTitle>Data</CardTitle>
              <CardDescription>
                History, models and settings live in this browser profile (in
                the desktop app, its data folder). Images only leave the device
                for API detectors you connect.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldTitle>Downloaded weights</FieldTitle>
                    <FieldDescription>
                      Hub models are cached after first use. Clearing forces a
                      re-download.
                    </FieldDescription>
                  </FieldContent>
                  <Button variant="outline" onClick={() => void clearCaches()}>
                    Clear cache
                  </Button>
                </Field>
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldTitle>Verification history</FieldTitle>
                    <FieldDescription>
                      Deletes every verification, image and result.
                    </FieldDescription>
                  </FieldContent>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="destructive">
                        <Trash2Icon />
                        Delete all
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          Delete all verifications?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          This can't be undone. Models are kept.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          variant="destructive"
                          onClick={() => void clearHistory()}
                        >
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>

          <p className="text-center text-xs text-muted-foreground">
            Image Verifier {__APP_VERSION__} · MIT License ·{" "}
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4"
            >
              Source
            </a>{" "}
            ·{" "}
            <a
              href={`${REPO_URL}/issues`}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4"
            >
              Report an issue
            </a>
          </p>
        </div>
      </div>
    </>
  )
}
