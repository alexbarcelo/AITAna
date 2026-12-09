'use client'

import {
  BookOpenCheck,
  Bot,
  CalendarRange,
  FileStack,
  FolderArchive,
  GraduationCap,
  Library,
  Upload,
  Users,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar'
import ThemeToggle from './ThemeToggle'

interface NavItem {
  title: string
  href: string
  icon: LucideIcon
  /** Other path prefixes that belong to this entry (detail pages). */
  match?: RegExp
}

const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: 'Grading',
    items: [
      { title: 'Submissions', href: '/', icon: FileStack, match: /^\/($|submissions)/ },
      { title: 'Batches', href: '/batches', icon: FolderArchive },
      { title: 'Upload submission', href: '/upload', icon: Upload },
    ],
  },
  {
    label: 'Setup',
    items: [
      { title: 'Rubrics', href: '/rubrics', icon: BookOpenCheck },
      { title: 'Courses', href: '/courses', icon: Library },
      { title: 'Editions', href: '/editions', icon: CalendarRange },
      { title: 'Students', href: '/students', icon: Users },
    ],
  },
  {
    label: 'Settings',
    items: [{ title: 'Models', href: '/models', icon: Bot }],
  },
]

function isActive(item: NavItem, pathname: string): boolean {
  if (item.match) return item.match.test(pathname)
  return pathname === item.href || pathname.startsWith(`${item.href}/`)
}

export default function AppSidebar() {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip="AITAna">
              <Link href="/" onClick={() => setOpenMobile(false)}>
                <div className="flex aspect-square size-8 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
                  <GraduationCap className="size-4" />
                </div>
                <div className="grid flex-1 text-left leading-tight">
                  <span className="font-heading text-base font-bold tracking-tight">AITAna</span>
                  <span className="truncate text-xs text-sidebar-foreground/70">Grading assistant</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {NAV.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel className="text-sidebar-foreground/60">{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active = isActive(item, pathname)
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={item.title}
                        className="data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground data-[active=true]:shadow-[inset_3px_0_0_var(--sidebar-primary)]"
                      >
                        <Link href={item.href} onClick={() => setOpenMobile(false)}>
                          <item.icon className={active ? 'text-sidebar-primary' : undefined} />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <ThemeToggle />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
