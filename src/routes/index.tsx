import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { ScanSearchIcon } from "lucide-react"

import { Composer } from "@/components/chat/composer"
import { ModelPicker } from "@/components/chat/model-picker"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { useModels } from "@/hooks/use-data"
import { useSettings } from "@/hooks/use-settings"
import { sendToModels } from "@/inference/runner"
import { createChat } from "@/lib/db"
import type { MessageInput } from "@/lib/types"

export const Route = createFileRoute("/")({ component: NewChat })

function NewChat() {
  const [settings, update] = useSettings()
  const models = useModels()
  const navigate = useNavigate()
  const selected = models.filter((m) => settings.defaultModelIds.includes(m.id))

  async function start(inputs: MessageInput[]) {
    const chat = await createChat(selected.map((m) => m.id))
    await navigate({ to: "/c/$chatId", params: { chatId: chat.id } })
    void sendToModels(chat.id, inputs, selected)
  }

  return (
    <>
      <PageHeader>
        <ModelPicker
          value={settings.defaultModelIds}
          onChange={(ids) => update({ defaultModelIds: ids })}
        />
      </PageHeader>
      <div className="flex flex-1 flex-col items-center justify-center gap-8 overflow-y-auto px-4 pb-[10vh]">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <ScanSearchIcon className="size-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            What should we classify?
          </h1>
          <p className="max-w-md text-sm text-muted-foreground">
            Models run entirely on this device with ONNX Runtime Web. Nothing
            you drop here is uploaded.
          </p>
          <div className="flex flex-wrap justify-center gap-1.5">
            {selected.map((m) => (
              <Badge key={m.id} variant="secondary">
                {m.name}
              </Badge>
            ))}
          </div>
        </div>
        <div className="w-full max-w-3xl">
          <Composer
            onSend={(inputs) => void start(inputs)}
            disabled={selected.length === 0}
            placeholder={
              selected.length === 0 ? "Select a model above first" : undefined
            }
          />
        </div>
      </div>
    </>
  )
}
