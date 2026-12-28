import type { Idea } from '@psst/contract'
import { relativeTime, ui } from '@psst/contract/de'
import { Link } from '@tanstack/react-router'
import { errorText } from '../api/client.ts'
import { useIdeaAction, useTrash } from '../api/queries.ts'
import { useToast } from '../components/Toast.tsx'
import { BackIcon, Button, backLink, ErrorNote, Spinner } from '../components/ui.tsx'
import { useGroupContext } from './GroupLayout.tsx'

export function TrashPage() {
  const { group } = useGroupContext()
  const query = useTrash(group.id)
  if (query.isPending) return <Spinner />
  if (query.error || !query.data) {
    return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
  }
  const { items, retentionDays } = query.data
  return (
    <div className="flex flex-col gap-4 px-5 pb-10 pt-6">
      <Link to="/g/$groupId/einstellungen" params={{ groupId: group.id }} className={backLink}>
        <BackIcon />
        {ui.group.navSettings}
      </Link>
      <h2 className="font-display text-[32px] leading-none">{ui.trash.title}</h2>
      <p className="text-muted">{ui.trash.hint(retentionDays)}</p>
      {items.length === 0 ? (
        <p className="text-ink">{ui.trash.empty}</p>
      ) : (
        <ul className="rounded-field bg-surface px-4">
          {items.map((idea) => (
            <TrashRow key={idea.id} idea={idea} writable={group.archivedAt === null} />
          ))}
        </ul>
      )}
    </div>
  )
}

function TrashRow({ idea, writable }: { idea: Idea; writable: boolean }) {
  const action = useIdeaAction(idea.id)
  const toast = useToast()
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-line py-3 last:border-b-0">
      <div className="min-w-0">
        <p className="text-[17px] text-ink">{idea.title}</p>
        <p className="text-[15px] text-muted">
          {ui.idea.for} {idea.recipients.map((r) => r.name).join(', ')} ·{' '}
          {ui.trash.deletedBy(idea.updatedBy.name, relativeTime(idea.deletedAt ?? idea.updatedAt))}
        </p>
      </div>
      {writable ? (
        <Button
          size="sm"
          variant="secondary"
          isDisabled={action.isPending}
          onPress={async () => {
            try {
              await action.mutateAsync({ type: 'restore' })
              toast.show(ui.trash.restored)
            } catch (err) {
              toast.show(errorText(err))
            }
          }}
        >
          {ui.idea.restore}
        </Button>
      ) : null}
    </li>
  )
}
