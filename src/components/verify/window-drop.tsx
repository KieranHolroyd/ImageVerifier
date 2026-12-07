import { useNavigate, useRouterState } from "@tanstack/react-router"
import { ImageUpIcon } from "lucide-react"
import { useEffect, useEffectEvent, useRef, useState } from "react"
import { toast } from "sonner"

import { useModels } from "@/hooks/use-data"
import { useSettings } from "@/hooks/use-settings"
import { verifyImages } from "@/inference/runner"
import { createChat, db } from "@/lib/db"
import { dragHasFiles, droppedImages } from "@/lib/dropped-files"
import { cn } from "@/lib/utils"
import type { ModelConfig } from "@/lib/types"

const chatIdFrom = (pathname: string) =>
  /^\/c\/([^/]+)/.exec(pathname)?.[1] ?? null

/**
 * The whole window is a drop target. Images (or folders of images) dropped
 * anywhere are verified immediately: into the open verification, or into a
 * new one with the enabled detectors.
 */
export function WindowDrop() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const navigate = useNavigate()
  const models = useModels()
  const [settings] = useSettings()
  const [active, setActive] = useState(false)
  const depth = useRef(0)

  const chatId = chatIdFrom(pathname)

  // Reads the latest route/models/settings without re-binding the listeners.
  const verifyDrop = useEffectEvent(async (pending: Promise<File[]>) => {
    const files = await pending
    if (files.length === 0) {
      toast.error("No images in that drop.")
      return
    }
    const inputs = files.map((f) => ({
      kind: "image" as const,
      blob: f,
      name: f.webkitRelativePath || f.name,
    }))

    let detectors: ModelConfig[]
    let id = chatId
    if (id) {
      const chat = await db.chats.get(id)
      detectors = models.filter((m) => chat?.modelIds.includes(m.id))
    } else {
      detectors = models.filter((m) => settings.defaultModelIds.includes(m.id))
    }
    if (detectors.length === 0) {
      toast.error("Enable at least one detector before verifying.")
      return
    }
    if (!id) {
      id = (await createChat(detectors.map((m) => m.id))).id
      await navigate({ to: "/c/$chatId", params: { chatId: id } })
    }
    toast.success(
      `Verifying ${files.length} image${files.length === 1 ? "" : "s"}`
    )
    void verifyImages(id, inputs, detectors)
  })

  useEffect(() => {
    const reset = () => {
      depth.current = 0
      setActive(false)
    }
    const onEnter = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return
      e.preventDefault()
      depth.current++
      setActive(true)
    }
    const onOver = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy"
    }
    const onLeave = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer)) return
      depth.current = Math.max(0, depth.current - 1)
      if (depth.current === 0) setActive(false)
    }
    const onDrop = (e: DragEvent) => {
      if (!dragHasFiles(e.dataTransfer) || !e.dataTransfer) return
      e.preventDefault()
      reset()
      void verifyDrop(droppedImages(e.dataTransfer))
    }

    window.addEventListener("dragenter", onEnter)
    window.addEventListener("dragover", onOver)
    window.addEventListener("dragleave", onLeave)
    window.addEventListener("drop", onDrop)
    window.addEventListener("dragend", reset)
    return () => {
      window.removeEventListener("dragenter", onEnter)
      window.removeEventListener("dragover", onOver)
      window.removeEventListener("dragleave", onLeave)
      window.removeEventListener("drop", onDrop)
      window.removeEventListener("dragend", reset)
    }
  }, [])

  const enabled = chatId
    ? null
    : models.filter((m) => settings.defaultModelIds.includes(m.id)).length

  return (
    <div
      aria-hidden={!active}
      data-testid="window-drop"
      className={cn(
        "pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-background/80 p-6 backdrop-blur-sm transition-opacity duration-150",
        active ? "opacity-100" : "opacity-0"
      )}
    >
      <div className="flex size-full flex-col items-center justify-center gap-4 rounded-3xl border-2 border-dashed border-primary bg-primary/5 text-center">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
          <ImageUpIcon className="size-8" />
        </span>
        <span className="text-xl font-semibold">Drop images to verify</span>
        <span className="text-sm text-muted-foreground">
          {chatId
            ? "They'll be added to this verification."
            : enabled
              ? `Starts a new verification with ${enabled} detector${enabled === 1 ? "" : "s"}. Folders work too.`
              : "Enable a detector first."}
        </span>
      </div>
    </div>
  )
}
