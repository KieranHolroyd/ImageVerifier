import { describe, expect, it } from "vitest"

import { modelKey, runtimeOf } from "@/inference/protocol"
import type { ModelConfig } from "@/lib/types"

const base: ModelConfig = {
  id: "m",
  name: "M",
  task: "image-classification",
  source: { kind: "hub", repo: "a/b" },
  dtype: "fp16",
  device: "gpu",
  topK: 5,
  availableDtypes: ["fp16", "fp32"],
  createdAt: 0,
}

describe("runtimeOf / modelKey", () => {
  it("defaults to ONNX", () => {
    expect(runtimeOf(base)).toBe("onnx")
  })

  it("keys Python models by precision, device and code trust", () => {
    const py = { ...base, runtime: "python" as const }
    expect(runtimeOf(py)).toBe("python")
    expect(modelKey(py)).not.toBe(modelKey({ ...py, device: "cpu" }))
    expect(modelKey(py)).not.toBe(modelKey({ ...py, trustRemoteCode: true }))
    expect(modelKey(py)).not.toBe(modelKey(base))
  })

  it("treats API sources as API detectors", () => {
    const api: ModelConfig = {
      ...base,
      source: { kind: "api", api: { provider: "openai" } },
    }
    expect(runtimeOf(api)).toBe("api")
    expect(modelKey(api)).toBe("api|m")
  })
})
