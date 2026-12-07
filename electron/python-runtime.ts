import { app, net } from "electron"
import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import fsp from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import readline from "node:readline"

import type {
  PythonAccelerator,
  PythonEvent,
  PythonResponse,
  PythonRuntimeInfo,
  PythonStatus,
} from "../src/lib/desktop-api"

/**
 * The desktop app's local Python runtime: a uv-managed virtualenv with
 * PyTorch (built for this machine's GPU), Transformers and timm, plus a
 * long-lived sidecar (python/verifier_server.py) that runs the Hugging Face
 * models the browser can't (anything without ONNX weights).
 */

const PYTHON_VERSION = "3.12"
const CP_TAG = "cp312"
const TORCH = ["torch", "torchvision"]
const LIBS = [
  "transformers",
  "timm",
  "pillow",
  "safetensors",
  "huggingface_hub",
  "accelerate",
]
/** Bump to make existing installs show as outdated. */
const ENV_VERSION = 1
const PYTORCH_WHL = "https://download.pytorch.org/whl"

type Accel = Exclude<PythonAccelerator, "auto">

interface Marker {
  version: number
  accelerator: Accel
  torchIndex: string | null
  installedAt: string
}

const exe = (name: string) =>
  process.platform === "win32" ? `${name}.exe` : name

function isFile(p: string) {
  try {
    return fs.statSync(p).isFile()
  } catch {
    return false
  }
}

/** The app-private uv (installed from the Settings page), if any. */
const bundledUvDir = () => path.join(app.getPath("userData"), "uv")

/**
 * uv on PATH or in the usual install locations. Apps started from a desktop
 * launcher often get a minimal PATH, so look in the common places too.
 */
export function findUv(): string | null {
  const home = os.homedir()
  const uv = exe("uv")
  const candidates = [
    process.env.UV_PATH,
    path.join(bundledUvDir(), uv),
    ...(process.env.PATH ?? "")
      .split(path.delimiter)
      .filter(Boolean)
      .map((d) => path.join(d, uv)),
    path.join(home, ".local", "bin", uv),
    path.join(home, ".cargo", "bin", uv),
    path.join(home, ".local", "share", "mise", "shims", uv),
    "/opt/homebrew/bin/uv",
    "/usr/local/bin/uv",
    "/usr/bin/uv",
    process.env.LOCALAPPDATA &&
      path.join(process.env.LOCALAPPDATA, "Programs", "uv", uv),
  ]
  return (
    candidates.find((c): c is string => typeof c === "string" && isFile(c)) ??
    null
  )
}

/** The best PyTorch build for this machine's GPU. */
export function detectAccelerator(): Accel {
  if (process.platform === "darwin")
    return process.arch === "arm64" ? "mps" : "cpu"
  if (process.platform === "linux") {
    if (fs.existsSync("/proc/driver/nvidia/version")) return "cuda"
    if (fs.existsSync("/dev/kfd")) return "rocm" // AMD ROCm kernel driver
    return "cpu"
  }
  if (process.platform === "win32") {
    const sys = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32")
    if (isFile(path.join(sys, "nvidia-smi.exe"))) return "cuda"
  }
  return "cpu"
}

function compareVersions(a: string, b: string) {
  const pa = a.split(".").map(Number)
  const pb = b.split(".").map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d
  }
  return 0
}

/**
 * The newest `rocmX`/`cuXXX` wheel index that has the newest torch for our
 * Python and platform, read from PyTorch's wheel listing.
 */
async function newestVariant(
  prefix: "rocm" | "cu",
  platform: RegExp,
  fallback: string
): Promise<string> {
  try {
    const res = await net.fetch(`${PYTORCH_WHL}/torch/`)
    const html = await res.text()
    const re = new RegExp(
      `torch-(\\d+(?:\\.\\d+)*)\\+(${prefix}[\\d.]+)-${CP_TAG}-${CP_TAG}-([^"#<]+?)\\.whl`,
      "g"
    )
    let best: { torch: string; variant: string } | null = null
    for (const [, torch, variant, plat] of html.matchAll(re)) {
      if (!platform.test(plat)) continue
      const n = variant.slice(prefix.length)
      if (
        !best ||
        compareVersions(torch, best.torch) > 0 ||
        (compareVersions(torch, best.torch) === 0 &&
          compareVersions(n, best.variant.slice(prefix.length)) > 0)
      )
        best = { torch, variant }
    }
    return `${PYTORCH_WHL}/${best?.variant ?? fallback}`
  } catch {
    return `${PYTORCH_WHL}/${fallback}`
  }
}

/** Where torch comes from; null = PyPI's default build. */
async function torchIndex(accel: Accel): Promise<string | null> {
  switch (accel) {
    case "rocm":
      return newestVariant("rocm", /linux.*x86_64/, "rocm7.2")
    case "cuda":
      // PyPI's Linux torch wheels are the CUDA build; Windows needs the index.
      return process.platform === "win32"
        ? newestVariant("cu", /win_amd64/, "cu128")
        : null
    case "cpu":
      return process.platform === "darwin" ? null : `${PYTORCH_WHL}/cpu`
    case "mps":
      return null
  }
}

/** A pip requirement: a name with optional extras/version, never a flag. */
const PACKAGE_RE =
  /^[A-Za-z0-9][A-Za-z0-9._-]*(\[[A-Za-z0-9,._-]+\])?([<>=!~]=?[A-Za-z0-9.*+!-]+)?$/

export class PythonRuntime {
  private proc: ChildProcess | null = null
  private ready: Promise<void> | null = null
  private running = false
  private pending = new Map<number, (r: PythonResponse) => void>()
  private nextId = 1
  private busy: "install" | null = null
  private error: string | null = null
  private info: PythonRuntimeInfo | null = null
  private stderrTail: string[] = []
  /** The install command in flight, killed if the app quits. */
  private child: ChildProcess | null = null

  constructor(private emit: (event: PythonEvent) => void) {}

  get envPath() {
    return path.join(app.getPath("userData"), "python-env")
  }

  private get pythonPath() {
    return process.platform === "win32"
      ? path.join(this.envPath, "Scripts", "python.exe")
      : path.join(this.envPath, "bin", "python")
  }

  private get markerPath() {
    return path.join(this.envPath, ".image-verifier.json")
  }

  private marker(): Marker | null {
    try {
      const m = JSON.parse(fs.readFileSync(this.markerPath, "utf8")) as Marker
      return isFile(this.pythonPath) ? m : null
    } catch {
      return null
    }
  }

  private serverScript() {
    return app.isPackaged
      ? path.join(process.resourcesPath, "python", "verifier_server.py")
      : path.join(app.getAppPath(), "python", "verifier_server.py")
  }

  status(): PythonStatus {
    const uv = findUv()
    const marker = this.marker()
    let state: PythonStatus["state"]
    if (this.busy) state = "installing"
    else if (!marker) state = uv ? "not-installed" : "no-uv"
    else if (this.running) state = "running"
    else if (this.proc) state = "starting"
    else if (this.error) state = "error"
    else state = "installed"
    return {
      state,
      uv,
      envPath: this.envPath,
      accelerator: marker?.accelerator ?? null,
      detected: detectAccelerator(),
      torchIndex: marker?.torchIndex ?? null,
      info: this.info,
      error: this.error,
    }
  }

  private pushStatus() {
    this.emit({ event: "status", status: this.status() })
  }

  private log(line: string) {
    this.emit({ event: "log", line })
  }

  /** Run a command, streaming its output to the log. */
  private run(cmd: string, args: string[], env: NodeJS.ProcessEnv = {}) {
    this.log(`$ ${[path.basename(cmd), ...args].join(" ")}`)
    return new Promise<void>((resolve, reject) => {
      const child = spawn(cmd, args, {
        env: { ...process.env, ...env },
        windowsHide: true,
      })
      this.child = child
      const tail: string[] = []
      const onLine = (line: string) => {
        if (!line.trim()) return
        tail.push(line)
        if (tail.length > 20) tail.shift()
        this.log(line)
      }
      readline.createInterface({ input: child.stdout }).on("line", onLine)
      readline.createInterface({ input: child.stderr }).on("line", onLine)
      child.on("error", reject)
      child.on("close", (code) => {
        if (this.child === child) this.child = null
        return code === 0
          ? resolve()
          : reject(
              new Error(
                `${path.basename(cmd)} exited with code ${code}: ${tail.slice(-3).join(" ")}`
              )
            )
      })
    })
  }

  private async exclusive(work: () => Promise<void>) {
    if (this.busy) throw new Error("The Python runtime is already installing")
    this.busy = "install"
    this.error = null
    this.pushStatus()
    try {
      await work()
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err)
      this.log(`✗ ${this.error}`)
    } finally {
      this.busy = null
      this.pushStatus()
    }
    return this.status()
  }

  /** Install uv into the app's data folder with Astral's installer. */
  installUv() {
    return this.exclusive(async () => {
      const env = { UV_INSTALL_DIR: bundledUvDir(), UV_NO_MODIFY_PATH: "1" }
      if (process.platform === "win32") {
        await this.run(
          "powershell",
          [
            "-ExecutionPolicy",
            "ByPass",
            "-NoProfile",
            "-Command",
            "irm https://astral.sh/uv/install.ps1 | iex",
          ],
          env
        )
      } else {
        await this.run(
          "sh",
          ["-c", "curl -LsSf https://astral.sh/uv/install.sh | sh"],
          env
        )
      }
      if (!findUv()) throw new Error("uv installed but could not be found")
    })
  }

  /** (Re)create the environment for an accelerator. Takes a few minutes. */
  install(requested: PythonAccelerator) {
    return this.exclusive(async () => {
      const uv = findUv()
      if (!uv) throw new Error("uv is not installed")
      const accel = requested === "auto" ? detectAccelerator() : requested
      await this.stop()
      this.info = null
      const index = await torchIndex(accel)
      this.log(
        `Installing PyTorch for ${accel.toUpperCase()} from ${index ?? "PyPI"}`
      )
      await fsp.rm(this.envPath, { recursive: true, force: true })
      await this.run(uv, ["venv", "--python", PYTHON_VERSION, this.envPath])
      const pip = ["pip", "install", "--python", this.pythonPath]
      await this.run(uv, [
        ...pip,
        ...TORCH,
        ...(index
          ? [
              "--index-url",
              index,
              "--extra-index-url",
              "https://pypi.org/simple",
              "--index-strategy",
              "unsafe-best-match",
            ]
          : []),
      ])
      // Separately, so nothing here can swap torch for PyPI's build.
      await this.run(uv, [...pip, ...LIBS])
      const marker: Marker = {
        version: ENV_VERSION,
        accelerator: accel,
        torchIndex: index,
        installedAt: new Date().toISOString(),
      }
      await fsp.writeFile(this.markerPath, JSON.stringify(marker, null, 2))
      this.log("✓ Python runtime installed")
      await this.start()
    })
  }

  /** Add packages a custom-code model needs, keeping torch pinned. */
  installPackages(packages: string[]) {
    return this.exclusive(async () => {
      const uv = findUv()
      if (!uv || !this.marker()) throw new Error("Install the runtime first")
      const bad = packages.find((p) => !PACKAGE_RE.test(p))
      if (bad) throw new Error(`Not a package name: ${bad}`)
      await this.stop()
      const constraints = path.join(this.envPath, "constraints.txt")
      await this.captureFreeze(uv, constraints)
      await this.run(uv, [
        "pip",
        "install",
        "--python",
        this.pythonPath,
        "--constraint",
        constraints,
        ...packages,
      ])
      this.log(`✓ Installed ${packages.join(", ")}`)
    })
  }

  private captureFreeze(uv: string, file: string) {
    return new Promise<void>((resolve, reject) => {
      const child = spawn(uv, ["pip", "freeze", "--python", this.pythonPath], {
        windowsHide: true,
      })
      let out = ""
      child.stdout.on("data", (d: Buffer) => (out += d.toString()))
      child.on("error", reject)
      child.on("close", () => {
        const pins = out
          .split(/\r?\n/)
          .filter((l) => /^(torch|torchvision)==/.test(l))
        fsp.writeFile(file, pins.join("\n") + "\n").then(resolve, reject)
      })
    })
  }

  async remove() {
    await this.stop()
    await fsp.rm(this.envPath, { recursive: true, force: true })
    this.info = null
    this.error = null
    this.pushStatus()
    return this.status()
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready
    if (!this.marker()) {
      return Promise.reject(
        new Error(
          "The Python runtime isn't installed. Install it in Policy & settings."
        )
      )
    }
    this.error = null
    this.stderrTail = []
    const proc = spawn(this.pythonPath, ["-u", this.serverScript()], {
      env: {
        ...process.env,
        PYTHONUNBUFFERED: "1",
        PYTHONIOENCODING: "utf-8",
        HF_HUB_DISABLE_TELEMETRY: "1",
        TRANSFORMERS_NO_ADVISORY_WARNINGS: "1",
      },
      windowsHide: true,
    })
    this.proc = proc
    this.pushStatus()

    this.ready = new Promise<void>((resolve, reject) => {
      readline.createInterface({ input: proc.stdout! }).on("line", (line) => {
        let msg: Record<string, unknown>
        try {
          msg = JSON.parse(line) as Record<string, unknown>
        } catch {
          this.log(line)
          return
        }
        if (msg.event === "ready") {
          this.running = true
          resolve()
          void this.request<PythonRuntimeInfo>({ type: "info" }).then((r) => {
            if (r.ok && r.data) this.info = r.data
            this.pushStatus()
          })
        } else if (msg.event === "progress") {
          this.emit(msg as unknown as PythonEvent)
        } else if (typeof msg.id === "number") {
          this.pending.get(msg.id)?.(msg as unknown as PythonResponse)
          this.pending.delete(msg.id)
        }
      })
      readline.createInterface({ input: proc.stderr! }).on("line", (line) => {
        this.stderrTail.push(line)
        if (this.stderrTail.length > 30) this.stderrTail.shift()
        this.log(line)
      })
      proc.on("error", (err) => {
        this.error = err.message
        reject(err)
      })
      proc.on("exit", (code, signal) => {
        const expected = signal === "SIGTERM" || this.proc !== proc
        const reason = expected
          ? "The Python runtime was stopped"
          : `The Python runtime exited (${signal ?? `code ${code}`}): ${this.stderrTail.slice(-3).join(" ")}`
        for (const done of this.pending.values())
          done({ ok: false, error: reason })
        this.pending.clear()
        if (!expected) this.error = reason
        if (this.proc === proc) {
          this.proc = null
          this.ready = null
          this.running = false
        }
        reject(new Error(reason))
        this.pushStatus()
      })
    })
    // Keep an unhandled rejection from surfacing when nobody awaits start().
    this.ready.catch(() => {})
    return this.ready
  }

  async request<T>(
    message: Record<string, unknown>
  ): Promise<PythonResponse<T>> {
    try {
      await this.start()
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      }
    }
    const proc = this.proc
    if (!proc?.stdin)
      return { ok: false, error: "Python runtime is not running" }
    const id = this.nextId++
    return new Promise((resolve) => {
      this.pending.set(id, resolve as (r: PythonResponse) => void)
      proc.stdin!.write(JSON.stringify({ ...message, id }) + "\n")
    })
  }

  async stop() {
    const proc = this.proc
    if (!proc) return this.status()
    this.proc = null
    this.ready = null
    this.running = false
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => proc.kill("SIGKILL"), 3000)
      proc.once("exit", () => {
        clearTimeout(timer)
        resolve()
      })
      proc.stdin?.end()
      proc.kill("SIGTERM")
    })
    this.pushStatus()
    return this.status()
  }

  dispose() {
    this.child?.kill()
    this.proc?.kill()
  }
}
