import '@fontsource/montserrat/700.css'
import '@fontsource-variable/roboto'
import '@fontsource-variable/roboto-mono'
import './globals.css'

import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import AppShell from '@/components/shell/AppShell'
import Providers from './providers'

export const metadata: Metadata = {
  title: { default: 'AITAna', template: '%s · AITAna' },
  description: 'LLM-assisted grading of labs and exams',
  icons: { icon: '/favicon.svg' },
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // next-themes sets the `dark` class before hydration.
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  )
}
