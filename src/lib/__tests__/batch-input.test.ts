import { describe, expect, it } from "vitest"

import { imageItems } from "@/lib/batch-input"

const file = (name: string, type: string, path = "") => {
  const f = new File([new Uint8Array([0])], name, { type })
  Object.defineProperty(f, "webkitRelativePath", { value: path })
  return f
}

describe("imageItems", () => {
  it("keeps images (by type or extension), sorted by their folder path", () => {
    const items = imageItems([
      file("b.jpg", "image/jpeg", "dataset/nsfw/b.jpg"),
      file("notes.txt", "text/plain", "dataset/notes.txt"),
      file("a.webp", "", "dataset/normal/a.webp"),
    ])
    expect(items.map((i) => i.name)).toEqual([
      "dataset/normal/a.webp",
      "dataset/nsfw/b.jpg",
    ])
    expect(items[0].input).toMatchObject({
      kind: "image",
      name: "dataset/normal/a.webp",
    })
  })
})
