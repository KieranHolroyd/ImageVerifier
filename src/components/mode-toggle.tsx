import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"

import { useTheme } from "@/components/theme-provider"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export function ModeToggle() {
  const { theme, setTheme } = useTheme()
  return (
    <ToggleGroup
      type="single"
      size="sm"
      variant="outline"
      value={theme}
      onValueChange={(v) => v && setTheme(v as typeof theme)}
      className="w-full group-data-[collapsible=icon]:hidden"
      aria-label="Theme"
    >
      <ToggleGroupItem value="light" aria-label="Light" className="flex-1">
        <SunIcon />
      </ToggleGroupItem>
      <ToggleGroupItem value="system" aria-label="System" className="flex-1">
        <MonitorIcon />
      </ToggleGroupItem>
      <ToggleGroupItem value="dark" aria-label="Dark" className="flex-1">
        <MoonIcon />
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
