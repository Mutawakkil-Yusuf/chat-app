import { useState } from 'react'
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
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useCreateReport, type ReportReason } from '@/hooks/useSafety'
import type { MessageWithRelations } from '@/types/models'

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'spam', label: 'Spam or scam' },
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'threats', label: 'Threats or violence' },
  { value: 'sexual', label: 'Sexual content' },
  { value: 'other', label: 'Something else' },
]

type ReportDialogProps = {
  message: MessageWithRelations | null
  onOpenChange: (open: boolean) => void
}

export function ReportDialog({ message, onOpenChange }: ReportDialogProps) {
  const [reason, setReason] = useState<ReportReason>('spam')
  const [note, setNote] = useState('')
  const createReport = useCreateReport()

  const close = (open: boolean) => {
    onOpenChange(open)
    if (!open) {
      setReason('spam')
      setNote('')
    }
  }

  const submit = async () => {
    if (!message) return
    try {
      await createReport.mutateAsync({
        messageId: message.id,
        reason,
        note: note.trim() || undefined,
      })
      toast.success('Reported. We will take a look.')
      close(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not send report')
    }
  }

  return (
    <Dialog open={message !== null} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Report this message</DialogTitle>
          <DialogDescription>
            Reports are private. The sender will not be told.
          </DialogDescription>
        </DialogHeader>

        {message ? (
          <p className="line-clamp-3 border-l-2 border-border pl-3 text-sm text-muted-foreground">
            {message.body}
          </p>
        ) : null}

        <div className="space-y-2" role="radiogroup" aria-label="Reason">
          {REASONS.map((item) => (
            <label
              key={item.value}
              className="flex cursor-pointer items-center gap-2 text-sm"
            >
              <input
                type="radio"
                name="report-reason"
                value={item.value}
                checked={reason === item.value}
                onChange={() => setReason(item.value)}
              />
              {item.label}
            </label>
          ))}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="report-note">Anything else? (optional)</Label>
          <Textarea
            id="report-note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="A short note helps"
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={createReport.isPending}
            onClick={() => void submit()}
          >
            Report
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
