import { describe, expect, it } from "vitest"

import {
  API_PROVIDERS,
  apiErrorMessage,
  extractScores,
  guessApiFailLabels,
  SECRET,
  type ApiImage,
} from "@/lib/api-providers"

const image: ApiImage = {
  bytes: new Uint8Array([1, 2, 3]).buffer,
  type: "image/png",
  name: "a.png",
  base64: "AQID",
}

describe("extractScores", () => {
  it("reads [{label, score}] lists, sorted", () => {
    expect(
      extractScores([
        { label: "normal", score: 0.2 },
        { label: "nsfw", score: 0.8 },
      ])
    ).toEqual([
      { label: "nsfw", score: 0.8 },
      { label: "normal", score: 0.2 },
    ])
  })

  it("finds class/confidence pairs nested in the response", () => {
    expect(
      extractScores({
        data: { predictions: [{ class: "fake", confidence: 0.9 }] },
      })
    ).toEqual([{ label: "fake", score: 0.9 }])
  })

  it("reads {label: score} maps", () => {
    expect(extractScores({ scores: { ai: 0.3, human: 0.7 } })).toEqual([
      { label: "human", score: 0.7 },
      { label: "ai", score: 0.3 },
    ])
  })

  it("follows an explicit path and clamps to 0–1", () => {
    expect(
      extractScores({ out: { r: [{ label: "x", score: 3 }] } }, "out.r")
    ).toEqual([{ label: "x", score: 1 }])
  })

  it("falls back to every numeric leaf", () => {
    expect(extractScores({ a: { b: 0.5 }, c: 0.1 })).toEqual([
      { label: "a.b", score: 0.5 },
      { label: "c", score: 0.1 },
    ])
  })
})

describe("guessApiFailLabels", () => {
  it("picks harmful labels and skips safe/negated ones", () => {
    expect(
      guessApiFailLabels([
        "nudity.sexual_activity",
        "nudity.none",
        "nudity.mildly_suggestive",
        "nudity.context.sea_lake_pool",
        "type.ai_generated",
        "general_not_nsfw_not_suggestive",
        "general_nsfw",
        "not_ai_generated",
        "no_sexual_activity",
        "self-harm/intent",
      ])
    ).toEqual([
      "nudity.sexual_activity",
      "type.ai_generated",
      "general_nsfw",
      "self-harm/intent",
    ])
  })
})

describe("providers", () => {
  it("OpenAI sends a data URL and reads category_scores", () => {
    const p = API_PROVIDERS.openai
    const req = p.build({ provider: "openai" }, image)
    expect(req.headers.Authorization).toBe(`Bearer ${SECRET}`)
    const body = JSON.parse((req.body as { text: string }).text)
    expect(body.input[0].image_url.url).toBe("data:image/png;base64,AQID")
    expect(
      p.parse(
        {
          results: [
            {
              flagged: false,
              category_scores: { sexual: 0.02, violence: 0.4 },
            },
          ],
        },
        { provider: "openai" }
      )
    ).toEqual([
      { label: "violence", score: 0.4 },
      { label: "sexual", score: 0.02 },
    ])
  })

  it("Azure maps severity 0–6 to 0–1", () => {
    const p = API_PROVIDERS.azure
    const req = p.build(
      { provider: "azure", endpoint: "https://x.cognitiveservices.azure.com/" },
      image
    )
    expect(req.url).toBe(
      "https://x.cognitiveservices.azure.com/contentsafety/image:analyze?api-version=2024-09-01"
    )
    expect(
      p.parse(
        {
          categoriesAnalysis: [
            { category: "Sexual", severity: 6 },
            { category: "Hate", severity: 0 },
          ],
        },
        { provider: "azure" }
      )
    ).toEqual([
      { label: "Sexual", score: 1 },
      { label: "Hate", score: 0 },
    ])
  })

  it("Sightengine flattens scores and surfaces failures", () => {
    const p = API_PROVIDERS.sightengine
    const req = p.build(
      { provider: "sightengine", user: "u1", model: "genai" },
      image
    )
    const fields = (req.body as { fields: { name: string; value?: string }[] })
      .fields
    expect(fields.find((f) => f.name === "api_secret")?.value).toBe(SECRET)
    expect(fields.find((f) => f.name === "api_user")?.value).toBe("u1")
    expect(
      p.parse(
        {
          status: "success",
          request: { id: "r", timestamp: 1, operations: 1 },
          type: { ai_generated: 0.97 },
          media: { id: "m", uri: "a.png" },
        },
        { provider: "sightengine" }
      )
    ).toEqual([{ label: "type.ai_generated", score: 0.97 }])
    expect(() =>
      p.parse(
        { status: "failure", error: { message: "Bad key" } },
        { provider: "sightengine" }
      )
    ).toThrow("Bad key")
  })

  it("Hive reads output classes", () => {
    expect(
      API_PROVIDERS.hive.parse(
        {
          status: [
            {
              response: {
                output: [
                  {
                    classes: [
                      { class: "general_nsfw", score: 0.1 },
                      { class: "general_not_nsfw_not_suggestive", score: 0.9 },
                    ],
                  },
                ],
              },
            },
          ],
        },
        { provider: "hive" }
      )[0]
    ).toEqual({ label: "general_not_nsfw_not_suggestive", score: 0.9 })
  })

  it("custom APIs send the key in the chosen header", () => {
    const p = API_PROVIDERS.custom
    const bearer = p.build(
      { provider: "custom", endpoint: "https://e/x", secret: "k" },
      image
    )
    expect(bearer.headers.Authorization).toBe(`Bearer ${SECRET}`)
    const raw = p.build(
      {
        provider: "custom",
        endpoint: "https://e/x",
        secret: "k",
        authHeader: "X-Api-Key",
        requestFormat: "json-base64",
        imageField: "img",
      },
      image
    )
    expect(raw.headers["X-Api-Key"]).toBe(SECRET)
    expect(JSON.parse((raw.body as { text: string }).text)).toEqual({
      img: "AQID",
    })
  })
})

describe("apiErrorMessage", () => {
  it("reads common error shapes", () => {
    expect(apiErrorMessage('{"error":{"message":"Invalid key"}}')).toBe(
      "Invalid key"
    )
    expect(apiErrorMessage('{"error":"Model is loading"}')).toBe(
      "Model is loading"
    )
    expect(apiErrorMessage("<html>Bad gateway</html>")).toBe(
      "<html>Bad gateway</html>"
    )
  })
})
