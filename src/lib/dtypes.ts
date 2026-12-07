import type { ModelDtype } from "@/lib/types"

/**
 * transformers.js picks `onnx/<file>{suffix}.onnx` based on dtype. This is the
 * inverse mapping so we can tell which dtypes a repo/folder actually ships.
 */
const SUFFIX_TO_DTYPE: Record<string, ModelDtype> = {
  "": "fp32",
  _fp16: "fp16",
  _quantized: "q8",
  _int8: "int8",
  _uint8: "uint8",
  _q4: "q4",
  _bnb4: "bnb4",
  _q4f16: "q4f16",
}

export const DTYPE_ORDER: ModelDtype[] = [
  "int8",
  "q8",
  "uint8",
  "fp16",
  "fp32",
  "q4",
  "q4f16",
  "bnb4",
]

export const DTYPE_LABELS: Record<ModelDtype, string> = {
  fp32: "fp32 (full precision)",
  fp16: "fp16 (half precision)",
  q8: "q8 (8-bit quantized)",
  int8: "int8 (8-bit signed)",
  uint8: "uint8 (8-bit unsigned)",
  q4: "q4 (4-bit)",
  bnb4: "bnb4 (4-bit bitsandbytes)",
  q4f16: "q4f16 (4-bit, fp16 activations)",
}

/**
 * Given repo-relative file paths, return the dtypes available for the main
 * `model` ONNX graph, in preference order.
 */
export function detectDtypes(paths: string[]): ModelDtype[] {
  const found = new Set<ModelDtype>()
  for (const path of paths) {
    const match = /(?:^|\/)onnx\/model(_[a-z0-9]+)?\.onnx$/i.exec(path)
    if (!match) continue
    const dtype = SUFFIX_TO_DTYPE[(match[1] ?? "").toLowerCase()]
    if (dtype) found.add(dtype)
  }
  return DTYPE_ORDER.filter((d) => found.has(d))
}

/** Prefer int8 (the common "quantized classifier" case), else best available. */
export function preferredDtype(available: ModelDtype[]): ModelDtype {
  return available[0] ?? "fp32"
}

/**
 * 8-bit graphs use dynamic quantization (DynamicQuantizeLinear/MatMulInteger),
 * which ONNX Runtime's WebGPU backend has no kernels for: those nodes fall back
 * to the CPU and the GPU round-trips make it slower than plain WASM.
 */
const CPU_ONLY_ON_WEBGPU = new Set<ModelDtype>(["int8", "uint8", "q8"])

export function slowOnWebGpu(dtype: ModelDtype): boolean {
  return CPU_ONLY_ON_WEBGPU.has(dtype)
}

/** Best dtype to run on WebGPU out of what the model ships. */
export function webGpuDtype(available: ModelDtype[]): ModelDtype | undefined {
  return (["fp16", "fp32", "q4f16", "q4"] as const).find((d) =>
    available.includes(d)
  )
}
