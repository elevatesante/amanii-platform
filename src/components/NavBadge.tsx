// Pastille rouge du menu : nombre d'éléments qui attendent une action.
export function NavBadge({ nombre }: { nombre: number | undefined }) {
  if (!nombre) return null
  return (
    <span
      className="ml-auto min-w-[22px] h-[22px] px-1.5 inline-flex items-center justify-center rounded-full bg-red-600 text-white font-body font-bold text-[12px] tabular-nums"
      aria-label={`${nombre} à traiter`}
    >
      {nombre}
    </span>
  )
}
