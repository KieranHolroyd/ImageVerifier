import { describe, expect, it } from "vitest"

import { assertDecoded } from "@/lib/decode"

describe("assertDecoded", () => {
  it("rejects an all-transparent RGBA buffer (broken canvas readback)", () => {
    expect(() => assertDecoded(new Uint8ClampedArray(16))).toThrow(
      /blank pixels/
    )
  })

  it("accepts any visible pixel, including pure black", () => {
    expect(() =>
      assertDecoded(new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255]))
    ).not.toThrow()
  })
})
