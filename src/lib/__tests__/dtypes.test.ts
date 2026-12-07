import { describe, expect, it } from "vitest"

import { detectDtypes, preferredDtype } from "@/lib/dtypes"

describe("detectDtypes", () => {
  it("maps transformers.js ONNX file suffixes to dtypes in preference order", () => {
    const files = [
      "config.json",
      "onnx/model.onnx",
      "onnx/model_fp16.onnx",
      "onnx/model_quantized.onnx",
      "onnx/model_int8.onnx",
      "onnx/model_q4.onnx",
    ]
    expect(detectDtypes(files)).toEqual(["int8", "q8", "fp16", "fp32", "q4"])
  })

  it("ignores non-model graphs and files outside onnx/", () => {
    expect(
      detectDtypes([
        "model.onnx",
        "onnx/decoder_model.onnx",
        "onnx/vision_encoder_int8.onnx",
      ])
    ).toEqual([])
  })

  it("prefers int8, falling back to fp32 when nothing is known", () => {
    expect(preferredDtype(["q8", "fp32"])).toBe("q8")
    expect(preferredDtype([])).toBe("fp32")
  })
})
