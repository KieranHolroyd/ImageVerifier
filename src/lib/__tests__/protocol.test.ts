import { describe, expect, it } from "vitest"

import { normalizeOutput, specFor } from "@/inference/protocol"
import { DEFAULT_MODELS } from "@/lib/default-models"

describe("normalizeOutput", () => {
  it("flattens nested pipeline output and sorts by score", () => {
    expect(
      normalizeOutput([
        [
          { label: "normal", score: 0.2 },
          { label: "nsfw", score: 0.8 },
        ],
      ])
    ).toEqual([
      { label: "nsfw", score: 0.8 },
      { label: "normal", score: 0.2 },
    ])
  })

  it("accepts a single object and drops junk", () => {
    expect(normalizeOutput({ label: "POSITIVE", score: 0.99 })).toEqual([
      { label: "POSITIVE", score: 0.99 },
    ])
    expect(normalizeOutput([null, 3, { label: 1 }])).toEqual([])
  })
})

describe("specFor", () => {
  it("keys pipelines by dtype and device so switching loads a new session", () => {
    const model = DEFAULT_MODELS[0]
    const a = specFor(model)
    const b = specFor({ ...model, dtype: "fp32" })
    expect(a.ref).toBe("onnx-community/nsfw_image_detection-ONNX")
    expect(a.dtype).toBe("int8")
    expect(a.key).not.toBe(b.key)
  })

  it("routes local models through the local/ prefix", () => {
    const spec = specFor({
      ...DEFAULT_MODELS[0],
      id: "abc",
      source: { kind: "local", folderName: "m" },
    })
    expect(spec).toMatchObject({ ref: "local/abc", local: true })
  })
})
