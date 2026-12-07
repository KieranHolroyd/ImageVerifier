import { describe, expect, it } from "vitest"

import { parseTextDataset } from "@/lib/batch-input"

describe("parseTextDataset", () => {
  it("reads one sample per line from plain text", () => {
    const items = parseTextDataset("x.txt", "hello\n\n  world  \n")
    expect(items.map((i) => i.input)).toEqual([
      { kind: "text", text: "hello" },
      { kind: "text", text: "world" },
    ])
  })

  it("reads text + label from JSONL and skips bad rows", () => {
    const items = parseTextDataset(
      "x.jsonl",
      '{"text":"you are great","label":"non-toxic"}\nnot json\n{"label":"x"}\n{"text":"ugh"}'
    )
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({
      label: "non-toxic",
      input: { text: "you are great" },
    })
    expect(items[1].label).toBeUndefined()
  })
})
