import { EmptyState } from '@/components/ui'

export function PlaceholderSection({ title }: { title: string }) {
  return (
    <EmptyState
      title={title}
      description={`La section ${title} sera disponible prochainement.`}
    />
  )
}
