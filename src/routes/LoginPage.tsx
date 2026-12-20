import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Mail } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Logo } from '@/components/brand/Logo'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { useAuth } from '@/providers/auth-context'

const schema = z.object({
  email: z.email('Enter a valid email address'),
})

type FormValues = z.infer<typeof schema>

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z"
      />
    </svg>
  )
}

export function LoginPage() {
  const { user, signInWithGoogle, signInWithMagicLink } = useAuth()
  const [linkSent, setLinkSent] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
  })

  const onGoogle = async () => {
    setGoogleLoading(true)
    const { error } = await signInWithGoogle()
    if (error) {
      toast.error(error)
      setGoogleLoading(false)
    }
  }

  const onSubmit = async ({ email }: FormValues) => {
    const { error } = await signInWithMagicLink(email)
    if (error) {
      toast.error(error)
      return
    }
    setLinkSent(true)
    toast.success('Check your inbox for the sign-in link')
  }

  if (user) return <Navigate to="/chats" replace />

  return (
    <div className="auth">
      <div className="auth-top">
        <Link to="/" aria-label="2gist home">
          <Logo />
        </Link>
        <ThemeToggle />
      </div>

      <div className="container auth-main">
        <div className="auth-note">
          <p className="page-kicker">Sign in</p>
          <h1 className="auth-title">
            Welcome <em>back.</em>
          </h1>
          <p className="auth-copy">
            Sign in to pick your conversations back up. No password to remember.
          </p>
          <p className="auth-quote">“Your people. Your gist.”</p>
        </div>

        <div className="auth-panel">
          <h2 className="auth-panel-title">Continue to 2gist</h2>
          <p className="auth-panel-sub">
            Use Google, or have a magic link sent to your inbox.
          </p>

          <button
            type="button"
            className="btn btn-hairline auth-google"
            onClick={onGoogle}
            disabled={googleLoading}
          >
            <GoogleIcon />
            Continue with Google
          </button>

          <div className="auth-or">or</div>

          {linkSent ? (
            <div className="auth-sent" role="status">
              <Mail aria-hidden="true" />
              <p className="auth-sent-title">Magic link sent</p>
              <p className="auth-sent-copy">
                Follow the link we emailed you to finish signing in.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="auth-form" noValidate>
              <div className="auth-field">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  {...register('email')}
                />
                {errors.email ? (
                  <p className="auth-error" role="alert">
                    {errors.email.message}
                  </p>
                ) : null}
              </div>
              <button
                type="submit"
                className="btn btn-ink auth-submit"
                disabled={isSubmitting}
              >
                <Mail aria-hidden="true" />
                Email me a sign-in link
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
