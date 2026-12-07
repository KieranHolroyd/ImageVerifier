import {
  CpuIcon,
  DownloadIcon,
  PlayIcon,
  PowerOffIcon,
  TerminalIcon,
  Trash2Icon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { pythonStore, usePythonLog, usePythonStatus } from "@/hooks/use-python"
import type { PythonAccelerator, PythonStatus } from "@/lib/desktop-api"

const ACCELERATOR_LABELS: Record<PythonAccelerator, string> = {
  auto: "Auto",
  rocm: "AMD ROCm",
  cuda: "NVIDIA CUDA",
  mps: "Apple Metal (MPS)",
  cpu: "CPU only",
}

const STATE_LABELS: Record<PythonStatus["state"], string> = {
  "no-uv": "uv not found",
  "not-installed": "Not installed",
  installing: "Installing…",
  installed: "Installed · stopped",
  starting: "Starting…",
  running: "Running",
  error: "Error",
}

function Log() {
  const log = usePythonLog()
  const end = useRef<HTMLDivElement>(null)
  // Braces matter: scrollIntoView returns a Promise in current Chromium, and
  // React would call a returned value as the effect's cleanup.
  useEffect(() => {
    void end.current?.scrollIntoView({ block: "nearest" })
  }, [log])
  if (log.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <TerminalIcon className="size-3" />
        Log
        <Button
          variant="ghost"
          size="xs"
          className="ml-auto"
          onClick={() => pythonStore.clearLog()}
        >
          Clear
        </Button>
      </div>
      <pre
        data-testid="python-log"
        className="max-h-56 overflow-auto rounded-md border bg-muted/50 p-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap"
      >
        {log.join("\n")}
        <div ref={end} />
      </pre>
    </div>
  )
}

/**
 * Settings for the desktop app's Python runtime: PyTorch + Transformers +
 * timm in a uv-managed virtualenv, for models without ONNX weights.
 */
export function PythonRuntimeCard() {
  const status = usePythonStatus()
  const [accelerator, setAccelerator] = useState<PythonAccelerator>("auto")
  const [busy, setBusy] = useState(false)
  const python = window.desktop?.python

  async function act(work: () => Promise<PythonStatus>, done?: string) {
    setBusy(true)
    try {
      const next = await work()
      pythonStore.setStatus(next)
      if (next.error) toast.error(next.error)
      else if (done) toast.success(done)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        Python runtime
        {status && (
          <Badge
            variant={status.state === "running" ? "secondary" : "outline"}
            data-testid="python-state"
          >
            {status.state === "installing" || status.state === "starting" ? (
              <Spinner />
            ) : null}
            {STATE_LABELS[status.state]}
          </Badge>
        )}
      </CardTitle>
      <CardDescription>
        Runs Hugging Face models without ONNX weights (PyTorch Transformers,
        timm and custom-code models) natively on your GPU, in a private Python
        environment managed by{" "}
        <a
          href="https://docs.astral.sh/uv/"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4"
        >
          uv
        </a>
        .
      </CardDescription>
    </CardHeader>
  )

  if (!python) {
    return (
      <Card>
        {header}
        <CardContent className="text-sm text-muted-foreground">
          Available in the desktop app. In the browser, only models with ONNX
          weights can run.
        </CardContent>
      </Card>
    )
  }

  if (!status) {
    return (
      <Card>
        {header}
        <CardContent>
          <Spinner />
        </CardContent>
      </Card>
    )
  }

  const installed = ["installed", "starting", "running", "error"].includes(
    status.state
  )
  const installing = status.state === "installing"

  const acceleratorSelect = (
    <Select
      value={accelerator}
      onValueChange={(v) => setAccelerator(v as PythonAccelerator)}
      disabled={busy || installing}
    >
      <SelectTrigger className="w-56" id="python-accelerator">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(ACCELERATOR_LABELS) as PythonAccelerator[]).map((a) => (
          <SelectItem key={a} value={a}>
            {a === "auto"
              ? `Auto (${ACCELERATOR_LABELS[status.detected]})`
              : ACCELERATOR_LABELS[a]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  return (
    <Card>
      {header}
      <CardContent>
        <FieldGroup>
          {status.state === "no-uv" && (
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>Install uv</FieldTitle>
                <FieldDescription>
                  uv downloads Python and the packages. Install it with your
                  package manager (and restart the app), or let the app fetch
                  Astral's installer into its own data folder.
                </FieldDescription>
              </FieldContent>
              <Button
                disabled={busy}
                onClick={() =>
                  void act(() => python.installUv(), "uv installed")
                }
              >
                {busy ? <Spinner /> : <DownloadIcon />}
                Install uv
              </Button>
            </Field>
          )}

          {(status.state === "not-installed" || installing) && (
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="python-accelerator">
                  Install the runtime
                </FieldLabel>
                <FieldDescription>
                  Python 3.12, PyTorch for your GPU, Transformers and timm. A
                  one-off download that takes a few minutes: about 1 GB for CPU,
                  and several GB for GPU builds (ROCm and CUDA can take over 10
                  GB on disk).
                </FieldDescription>
              </FieldContent>
              <div className="flex flex-wrap gap-2">
                {acceleratorSelect}
                <Button
                  disabled={busy || installing}
                  onClick={() =>
                    void act(
                      () => python.install(accelerator),
                      "Python runtime installed"
                    )
                  }
                >
                  {installing ? <Spinner /> : <DownloadIcon />}
                  {installing ? "Installing…" : "Install"}
                </Button>
              </div>
            </Field>
          )}

          {installed && (
            <>
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline" className="gap-1">
                  <CpuIcon />
                  {status.info?.gpu ??
                    (status.info
                      ? "CPU"
                      : ACCELERATOR_LABELS[status.accelerator ?? "cpu"])}
                </Badge>
                {status.info && (
                  <>
                    <Badge variant="outline">
                      PyTorch {status.info.torch} · {status.info.backend}
                    </Badge>
                    <Badge variant="outline">
                      Transformers {status.info.transformers}
                    </Badge>
                    {status.info.timm && (
                      <Badge variant="outline">timm {status.info.timm}</Badge>
                    )}
                    <Badge variant="outline">Python {status.info.python}</Badge>
                  </>
                )}
              </div>
              {status.error && (
                <p className="text-sm break-words text-destructive">
                  {status.error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {status.state === "running" || status.state === "starting" ? (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void act(() => python.stop())}
                  >
                    <PowerOffIcon />
                    Stop
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        const r = await python.request({ type: "info" })
                        if (!r.ok) throw new Error(r.error)
                        return python.status()
                      })
                    }
                  >
                    <PlayIcon />
                    Start
                  </Button>
                )}
                <span className="ml-auto flex flex-wrap gap-2">
                  {acceleratorSelect}
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void act(
                        () => python.install(accelerator),
                        "Python runtime reinstalled"
                      )
                    }
                  >
                    <DownloadIcon />
                    Reinstall
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void act(() => python.remove(), "Python runtime removed")
                    }
                  >
                    <Trash2Icon />
                    Remove
                  </Button>
                </span>
              </div>
              <FieldDescription>
                Environment: <code>{status.envPath}</code>. Model weights are
                kept in the Hugging Face cache (
                <code>~/.cache/huggingface</code>
                ).
              </FieldDescription>
            </>
          )}

          {status.state !== "installing" &&
            status.state === "not-installed" &&
            status.error && (
              <p className="text-sm break-words text-destructive">
                {status.error}
              </p>
            )}
          <Log />
        </FieldGroup>
      </CardContent>
    </Card>
  )
}
