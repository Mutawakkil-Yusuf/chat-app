import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { UserAvatar } from '@/components/UserAvatar'
import { useUpdateProfile } from '@/hooks/useProfile'
import { useMyBlocks, useUnblockUser } from '@/hooks/useSafety'
import {
  getPushState,
  subscribeToPush,
  unsubscribeFromPush,
  type PushState,
} from '@/lib/push'
import {
  canInstall,
  isIOS,
  isStandalone,
  promptInstall,
  subscribeInstall,
} from '@/lib/pwa-install'
import { isSoundEnabled, playSound, setSoundEnabled } from '@/lib/sounds'
import type { Profile } from '@/types/models'

const schema = z.object({
  display_name: z.string().trim().min(1, 'Name is required').max(50),
  username: z
    .string()
    .trim()
    .min(3, 'At least 3 characters')
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/, 'Letters, numbers and underscores only'),
  avatar_url: z.union([z.url('Enter a valid URL'), z.literal('')]),
  bio: z.string().trim().max(160, 'Keep it under 160 characters').optional(),
})

type FormValues = z.infer<typeof schema>

type ProfileDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: string
  profile: Profile
}

export function ProfileDialog({
  open,
  onOpenChange,
  userId,
  profile,
}: ProfileDialogProps) {
  const updateProfile = useUpdateProfile(userId)
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      display_name: profile.display_name,
      username: profile.username,
      avatar_url: profile.avatar_url ?? '',
      bio: profile.bio ?? '',
    },
  })

  useEffect(() => {
    if (open) {
      reset({
        display_name: profile.display_name,
        username: profile.username,
        avatar_url: profile.avatar_url ?? '',
        bio: profile.bio ?? '',
      })
    }
  }, [open, profile, reset])

  const avatarUrl = useWatch({ control, name: 'avatar_url' })
  const displayName = useWatch({ control, name: 'display_name' })

  const onSubmit = async (values: FormValues) => {
    try {
      await updateProfile.mutateAsync({
        display_name: values.display_name.trim(),
        username: values.username.trim(),
        avatar_url: values.avatar_url.trim() ? values.avatar_url.trim() : null,
        bio: values.bio?.trim() ? values.bio.trim() : null,
      })
      toast.success('Profile updated')
      onOpenChange(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update profile')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Your profile</DialogTitle>
          <DialogDescription>Update how others see you in chat.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
          <div className="flex justify-center">
            <UserAvatar
              id={userId}
              name={displayName || profile.display_name}
              avatarUrl={avatarUrl || null}
              size={52}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-name">Display name</Label>
            <Input
              id="profile-name"
              {...register('display_name')}
              aria-invalid={!!errors.display_name}
            />
            {errors.display_name ? (
              <p className="text-xs text-destructive">{errors.display_name.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-username">Username</Label>
            <Input
              id="profile-username"
              {...register('username')}
              aria-invalid={!!errors.username}
            />
            {errors.username ? (
              <p className="text-xs text-destructive">{errors.username.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-avatar">Avatar URL</Label>
            <Input
              id="profile-avatar"
              placeholder="https://…"
              {...register('avatar_url')}
              aria-invalid={!!errors.avatar_url}
            />
            {errors.avatar_url ? (
              <p className="text-xs text-destructive">{errors.avatar_url.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-bio">Bio</Label>
            <Textarea
              id="profile-bio"
              rows={2}
              placeholder="A short line about you"
              {...register('bio')}
              aria-invalid={!!errors.bio}
            />
            {errors.bio ? (
              <p className="text-xs text-destructive">{errors.bio.message}</p>
            ) : null}
          </div>

          <DialogFooter className="flex-row gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="animate-spin" /> : null}
              Save changes
            </Button>
          </DialogFooter>
        </form>

        <div className="space-y-4 border-t border-border pt-3">
          <SoundsSection />
          <InstallSection />
          <NotificationsSection />
          <BlockedSection userId={userId} />
        </div>
      </DialogContent>
    </Dialog>
  )
}

function NotificationsSection() {
  const [pushState, setPushState] = useState<PushState | 'loading' | 'error'>('loading')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    getPushState()
      .then((state) => {
        if (!cancelled) setPushState(state)
      })
      .catch(() => {
        if (!cancelled) setPushState('error')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const toggle = async () => {
    setBusy(true)
    try {
      if (pushState === 'subscribed') {
        await unsubscribeFromPush()
        setPushState('prompt')
        toast.success('Notifications off')
      } else {
        await subscribeToPush()
        setPushState('subscribed')
        toast.success('Notifications on')
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Could not change notifications',
      )
      setPushState(await getPushState().catch(() => 'prompt' as PushState))
    } finally {
      setBusy(false)
    }
  }

  const statusText =
    pushState === 'loading'
      ? 'Checking…'
      : pushState === 'subscribed'
        ? 'On. New messages will ping this device.'
        : pushState === 'denied'
          ? 'Blocked in your browser settings.'
          : pushState === 'unsupported'
            ? 'Not supported in this browser.'
            : pushState === 'error'
              ? 'Could not check right now.'
              : 'Off. Turn on to get pinged about new messages.'

  const canToggle =
    !busy &&
    pushState !== 'loading' &&
    pushState !== 'unsupported' &&
    pushState !== 'denied' &&
    pushState !== 'error'

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">Push notifications</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!canToggle}
          onClick={() => void toggle()}
        >
          {pushState === 'subscribed' ? 'Turn off' : 'Turn on'}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{statusText}</p>
    </div>
  )
}

function BlockedSection({ userId }: { userId: string }) {
  const { data: blocks } = useMyBlocks(userId)
  const unblockUser = useUnblockUser(userId)

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Blocked people</p>
      {!blocks || blocks.length === 0 ? (
        <p className="text-xs text-muted-foreground">No one blocked.</p>
      ) : (
        <ul className="space-y-2">
          {blocks.map((block) => (
            <li key={block.blocked_id} className="flex items-center gap-2">
              <UserAvatar
                id={block.blocked_id}
                name={block.display_name}
                avatarUrl={block.avatar_url}
                size={28}
              />
              <span className="min-w-0 flex-1 truncate text-sm">
                {block.display_name}
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={unblockUser.isPending}
                onClick={() =>
                  unblockUser.mutate(block.blocked_id, {
                    onSuccess: () => toast.success('Unblocked'),
                    onError: () => toast.error('Failed to unblock'),
                  })
                }
              >
                Unblock
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function InstallSection() {
  const [available, setAvailable] = useState(() => canInstall())

  useEffect(() => subscribeInstall(() => setAvailable(canInstall())), [])

  if (isStandalone()) return null
  if (!available && !isIOS()) return null

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">Install app</p>
        {available ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void promptInstall().then((outcome) => {
                if (outcome === 'accepted') toast.success('Installing 2gist')
              })
            }}
          >
            Install
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {available
          ? 'Add 2gist to your home screen for the full app feel.'
          : 'On iPhone: tap Share, then Add to Home Screen.'}
      </p>
    </div>
  )
}

function SoundsSection() {
  const [enabled, setEnabled] = useState(() => isSoundEnabled())

  const toggle = () => {
    const next = !enabled
    setSoundEnabled(next)
    setEnabled(next)
    if (next) playSound('received')
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">Message sounds</p>
        <Button type="button" size="sm" variant="outline" onClick={toggle}>
          {enabled ? 'Turn off' : 'Turn on'}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {enabled
          ? 'Soft blips for sending, receiving and reactions.'
          : 'Quiet mode. No blips.'}
      </p>
    </div>
  )
}
