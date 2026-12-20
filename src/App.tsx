import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { MarketingLayout } from '@/components/landing/MarketingLayout'
import { LandingPage } from '@/routes/LandingPage'

const LoginPage = lazy(() =>
  import('@/routes/LoginPage').then((m) => ({ default: m.LoginPage })),
)
const FeaturesPage = lazy(() =>
  import('@/routes/FeaturesPage').then((m) => ({ default: m.FeaturesPage })),
)
const AboutPage = lazy(() =>
  import('@/routes/AboutPage').then((m) => ({ default: m.AboutPage })),
)
const ChatPage = lazy(() =>
  import('@/routes/ChatPage').then((m) => ({ default: m.ChatPage })),
)
const NotFoundPage = lazy(() =>
  import('@/routes/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
)

export default function App() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center">Loading…</div>
      }
    >
      <Routes>
        <Route element={<MarketingLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/features" element={<FeaturesPage />} />
          <Route path="/about" element={<AboutPage />} />
        </Route>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/chats" element={<ChatPage />} />
          <Route path="/chats/:conversationId" element={<ChatPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}
