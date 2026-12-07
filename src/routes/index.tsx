import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { ShieldCheckIcon } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { CheckPicker } from "@/components/verify/check-picker"
import { Dropzone } from "@/components/verify/dropzone"
import { DetectorToggles } from "@/components/verify/detector-toggles"
import { useModels } from "@/hooks/use-data"
import { useSettings } from "@/hooks/use-settings"
import { verifyImages } from "@/inference/runner"
import { createChat } from "@/lib/db"
import { formatPercent } from "@/lib/format"
import type { MessageInput } from "@/lib/types"

export const Route = createFileRoute("/")({ component: NewVerification })

function NewVerification() {
  const [settings, update] = useSettings()
  const models = useModels()
  const navigate = useNavigate()
  const selected = models.filter((m) => settings.defaultModelIds.includes(m.id))

  async function start(inputs: MessageInput[]) {
    const chat = await createChat(selected.map((m) => m.id))
    await navigate({ to: "/c/$chatId", params: { chatId: chat.id } })
    void verifyImages(chat.id, inputs, selected)
  }

  return (
    <>
      <PageHeader>
        <CheckPicker
          value={settings.defaultModelIds}
          onChange={(ids) => update({ defaultModelIds: ids })}
        />
      </PageHeader>
      <div className="flex flex-1 flex-col items-center overflow-y-auto px-4 py-[8vh]">
        <div className="flex w-full max-w-3xl flex-col gap-8">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <ShieldCheckIcon className="size-6" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Verify images
            </h1>
            <p className="max-w-lg text-sm text-muted-foreground">
              Every image runs through the enabled detectors on this device and
              gets a pass, review or fail verdict. Nothing is uploaded.
            </p>
          </div>

          <Dropzone
            onVerify={(inputs) => void start(inputs)}
            disabled={selected.length === 0}
            disabledReason="Enable at least one detector below"
          />

          <div className="flex flex-col gap-2">
            <DetectorToggles
              value={settings.defaultModelIds}
              onChange={(ids) => update({ defaultModelIds: ids })}
            />
            <p className="text-xs text-muted-foreground">
              Images go to review from{" "}
              {formatPercent(settings.reviewThreshold, 0)} risk and fail from{" "}
              {formatPercent(settings.failThreshold, 0)}. Change this under
              Policy & settings.
            </p>
          </div>
        </div>
      </div>
    </>
  )
}
