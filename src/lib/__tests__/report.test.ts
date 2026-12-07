import { describe, expect, it } from "vitest"

import { verificationCsv } from "@/lib/report"
import type { Message } from "@/lib/types"

describe("verificationCsv", () => {
  it("writes one row per image with per-check columns", () => {
    const message: Message = {
      id: "m1",
      chatId: "c",
      createdAt: Date.UTC(2026, 0, 1),
      input: { kind: "image", blob: new Blob(), name: 'beach, "day".png' },
      results: [
        { modelId: "a", modelName: "NSFW", status: "done" },
        { modelId: "b", modelName: "AI", status: "error" },
      ],
    }
    const csv = verificationCsv(
      [message],
      new Map([
        [
          "m1",
          {
            verdict: "fail",
            checks: [
              {
                modelId: "a",
                verdict: "pass",
                risk: 0.01,
                label: "nsfw",
                failLabels: ["nsfw"],
              },
              {
                modelId: "b",
                verdict: "error",
                risk: null,
                label: null,
                failLabels: [],
              },
            ],
          },
        ],
      ])
    )
    expect(csv.split("\n")).toEqual([
      "file,verified_at,verdict,NSFW verdict,NSFW risk,NSFW label,AI verdict,AI risk,AI label",
      '"beach, ""day"".png",2026-01-01T00:00:00.000Z,fail,pass,0.0100,nsfw,error,,',
    ])
  })
})
