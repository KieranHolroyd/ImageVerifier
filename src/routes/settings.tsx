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
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { useSettings } from "@/hooks/use-settings"
import { inference } from "@/inference/client"
import { db } from "@/lib/db"
import { formatBytes, formatPercent } from "@/lib/format"

export const Route = createFileRoute("/settings")({ component: SettingsPage })

declare global {
  interface Window {
    desktop?: { platform: string; versions: Record<string, string> }
  }
}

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

  async function clearChats() {
    await db.transaction("rw", db.chats, db.messages, async () => {
      await db.messages.clear()
      await db.chats.clear()
    })
    toast.success("Chat history cleared")
    void env.refetch()
  }

  return (
    <>
      <PageHeader>
        <h1 className="font-medium">Settings</h1>
      </PageHeader>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
          <Card>
            <CardHeader>
              <CardTitle>Flagging</CardTitle>
              <CardDescription>
                Results whose label is in this list and scores at or above the
                threshold are highlighted in red.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="flag-labels">Flag labels</FieldLabel>
                  <Input
                    id="flag-labels"
                    value={settings.flagLabels}
                    onChange={(e) => update({ flagLabels: e.target.value })}
                  />
                  <FieldDescription>
                    Comma-separated, case-insensitive.
                  </FieldDescription>
                </Field>
                <Field>
                  <div className="flex items-center justify-between">
                    <FieldTitle>Threshold</FieldTitle>
                    <span className="font-mono text-sm tabular-nums">
                      {formatPercent(settings.flagThreshold, 0)}
                    </span>
                  </div>
                  <Slider
                    min={0}
                    max={1}
                    step={0.01}
                    value={[settings.flagThreshold]}
                    onValueChange={([v]) => update({ flagThreshold: v })}
                    aria-label="Flag threshold"
                  />
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Runtime</CardTitle>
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

          <Card>
            <CardHeader>
              <CardTitle>Data</CardTitle>
              <CardDescription>
                All data lives in this browser profile only.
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
                    <FieldTitle>Chat history</FieldTitle>
                    <FieldDescription>
                      Deletes every chat, image and result.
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
                        <AlertDialogTitle>Delete all chats?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This can't be undone. Models are kept.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          variant="destructive"
                          onClick={() => void clearChats()}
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
        </div>
      </div>
    </>
  )
}
