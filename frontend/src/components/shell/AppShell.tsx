'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'
import AppSidebar from './AppSidebar'

/** Sidebar + a slim top bar (sidebar toggle) around every page. */
export default function AppShell({ children }: { children: ReactNode }) {
  // The segmentation editor shows the PDF and its text side by side -- it
  // needs the whole width, not the reading-width container.
  const fullWidth = /^\/submissions\/[^/]+\/segments$/.test(usePathname())
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80">
          <SidebarTrigger className="-ml-1" />
        </header>
        <main className={cn('flex-1 px-4 py-6 md:px-8', fullWidth ? '' : 'mx-auto w-full max-w-7xl')}>{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}
