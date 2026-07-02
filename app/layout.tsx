import { Suspense } from 'react'
import type { Metadata } from 'next'
import './globals.css'
import PortfolioBar from '@/components/PortfolioBar'


export const metadata: Metadata = {
  title: 'Auction Room',
  description: 'Real-time live auction platform for any league',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Suspense fallback={null}><PortfolioBar /></Suspense>{children}<Suspense fallback={null}><PortfolioBar /></Suspense></body>
    </html>
  )
}
