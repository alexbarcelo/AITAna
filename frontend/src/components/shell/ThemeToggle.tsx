'use client'

import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useSyncExternalStore } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar'

const OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
] as const

/** Light / dark / follow the OS. The choice is kept per browser (next-themes). */
export default function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  // The stored theme is only known on the client; render a neutral icon until then.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
  const current = OPTIONS.find((o) => o.value === (mounted ? theme : 'system')) ?? OPTIONS[2]
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton tooltip="Theme">
              <current.icon />
              <span>Theme: {current.label}</span>
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="min-w-40">
            <DropdownMenuRadioGroup value={mounted ? theme : 'system'} onValueChange={setTheme}>
              {OPTIONS.map((o) => (
                <DropdownMenuRadioItem key={o.value} value={o.value}>
                  <o.icon className="size-4" />
                  {o.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
