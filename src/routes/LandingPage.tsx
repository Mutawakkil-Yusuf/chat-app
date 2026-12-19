import { Hero } from '@/components/landing/Hero'
import { SpreadVignette } from '@/components/landing/SpreadVignette'
import { NotesSection } from '@/components/landing/NotesSection'
import { CtaBand } from '@/components/landing/CtaBand'

export function LandingPage() {
  return (
    <>
      <Hero />
      <SpreadVignette />
      <NotesSection />
      <CtaBand />
    </>
  )
}
