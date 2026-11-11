import type { ReactNode } from 'react'

interface TooltipProps {
  lines: string[]
  children: ReactNode
}

// Tooltip CSS pur (group-hover), sans JS de positionnement — suffisant pour un contenu
// court affiché au survol d'un élément inline (pas de collision de bord gérée).
export function Tooltip({ lines, children }: TooltipProps) {
  if (lines.length === 0) return <>{children}</>

  return (
    <span className="relative inline-flex group focus-within:z-10 hover:z-10">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:flex group-focus-within:flex flex-col gap-0.5 whitespace-nowrap rounded-lg bg-text-primary px-3 py-2 font-body text-scale-xs text-white shadow-lg z-50"
      >
        {lines.map((line, i) => (
          <span key={i}>{line}</span>
        ))}
        <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-text-primary" />
      </span>
    </span>
  )
}
