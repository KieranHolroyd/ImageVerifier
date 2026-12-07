/**
 * The bridge the Electron preload exposes as `window.desktop`. Types only:
 * shared by the renderer (src/) and the main process (electron/).
 */

export type PythonAccelerator = "auto" | "rocm" | "cuda" | "mps" | "cpu"

export type PythonState =
  /** uv (the Python package manager) isn't installed. */
  | "no-uv"
  | "not-installed"
  | "installing"
  | "installed"
  | "starting"
  | "running"
  | "error"

export interface PythonRuntimeInfo {
  python: string
  torch: string
  transformers: string
  timm: string | null
  /** rocm | cuda | mps | cpu */
  backend: string
  gpu: string | null
}

export interface PythonStatus {
  state: PythonState
  uv: string | null
  envPath: string
  /** What the environment was installed for. */
  accelerator: PythonAccelerator | null
  /** What `auto` resolves to on this machine. */
  detected: Exclude<PythonAccelerator, "auto">
  /** PyTorch wheel index the install used (or will use). */
  torchIndex: string | null
  info: PythonRuntimeInfo | null
  error: string | null
}

export type PythonEvent =
  | { event: "status"; status: PythonStatus }
  | { event: "log"; line: string }
  | { event: "progress"; key: string; loaded: number; total: number }

export interface PythonResponse<T = unknown> {
  ok: boolean
  data?: T
  error?: string
  /** pip packages a custom-code model imports but the env lacks. */
  missing?: string[]
}

export interface ApiFormField {
  name: string
  value?: string
  file?: { data: ArrayBuffer; filename: string; type: string }
}

/**
 * An HTTP request made by the main process (no CORS). `{{secret}}` in the URL,
 * header values, JSON body or form values is replaced with the decrypted key.
 */
export interface ApiRequest {
  url: string
  method: "GET" | "POST"
  headers: Record<string, string>
  body?:
    | { kind: "binary"; data: ArrayBuffer; type: string }
    | { kind: "text"; text: string }
    | { kind: "form"; fields: ApiFormField[] }
  /** Encrypted key (from secrets.encrypt). */
  secret?: string
  timeoutMs?: number
}

export interface ApiResponse {
  status: number
  statusText: string
  contentType: string
  text: string
}

export interface DesktopApi {
  platform: string
  versions: Record<string, string>
  python: {
    status(): Promise<PythonStatus>
    /** Install uv into the app's data folder (Astral's installer). */
    installUv(): Promise<PythonStatus>
    install(accelerator: PythonAccelerator): Promise<PythonStatus>
    installPackages(packages: string[]): Promise<PythonStatus>
    remove(): Promise<PythonStatus>
    stop(): Promise<PythonStatus>
    request<T>(message: Record<string, unknown>): Promise<PythonResponse<T>>
    onEvent(listener: (event: PythonEvent) => void): () => void
  }
  api: {
    fetch(request: ApiRequest): Promise<ApiResponse>
  }
  secrets: {
    /** null when the OS has no keychain: store nothing secret then. */
    encrypt(plain: string): Promise<string | null>
  }
}

declare global {
  interface Window {
    desktop?: DesktopApi
  }
}
