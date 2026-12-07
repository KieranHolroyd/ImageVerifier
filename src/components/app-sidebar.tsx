import { Link, useNavigate, useRouterState } from "@tanstack/react-router"
import {
  BoxesIcon,
  FlaskConicalIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  ScanSearchIcon,
  SettingsIcon,
  SquarePenIcon,
  Trash2Icon,
} from "lucide-react"
import { useMemo } from "react"

import { ModeToggle } from "@/components/mode-toggle"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar"
import { useChats } from "@/hooks/use-data"
import { deleteChat } from "@/lib/db"
import { relativeDay } from "@/lib/format"
import type { Chat } from "@/lib/types"

const NAV = [
  { to: "/models", label: "Models", icon: BoxesIcon },
  { to: "/batch", label: "Batch eval", icon: FlaskConicalIcon },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
] as const

export function AppSidebar() {
  const chats = useChats()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const navigate = useNavigate()

  const groups = useMemo(() => {
    const map = new Map<string, Chat[]>()
    for (const chat of chats) {
      const key = relativeDay(chat.updatedAt)
      map.set(key, [...(map.get(key) ?? []), chat])
    }
    return [...map.entries()]
  }, [chats])

  async function remove(chat: Chat) {
    await deleteChat(chat.id)
    if (pathname === `/c/${chat.id}`) navigate({ to: "/" })
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link to="/">
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <ScanSearchIcon className="size-4" />
                </div>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="truncate font-semibold">Classifier UI</span>
                  <span className="truncate text-xs text-muted-foreground">
                    Local ONNX model testing
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip="New chat"
              isActive={pathname === "/"}
            >
              <Link to="/">
                <SquarePenIcon />
                <span>New chat</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {NAV.map((item) => (
            <SidebarMenuItem key={item.to}>
              <SidebarMenuButton
                asChild
                tooltip={item.label}
                isActive={pathname.startsWith(item.to)}
              >
                <Link to={item.to}>
                  <item.icon />
                  <span>{item.label}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="group-data-[collapsible=icon]:hidden">
        {groups.length === 0 && (
          <p className="px-4 py-2 text-xs text-muted-foreground">
            No chats yet. Drop an image or type some text to start.
          </p>
        )}
        {groups.map(([label, items]) => (
          <SidebarGroup key={label}>
            <SidebarGroupLabel>{label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {items.map((chat) => (
                  <SidebarMenuItem key={chat.id}>
                    <SidebarMenuButton
                      asChild
                      isActive={pathname === `/c/${chat.id}`}
                    >
                      <Link to="/c/$chatId" params={{ chatId: chat.id }}>
                        <MessageSquareIcon />
                        <span>{chat.title}</span>
                      </Link>
                    </SidebarMenuButton>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <SidebarMenuAction showOnHover>
                          <MoreHorizontalIcon />
                          <span className="sr-only">Chat actions</span>
                        </SidebarMenuAction>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent side="right" align="start">
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() => void remove(chat)}
                        >
                          <Trash2Icon />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <ModeToggle />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
