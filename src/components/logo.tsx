import { cn } from '#/lib/cn'

/** Bildmarke: die Wasserwaagen-Libelle in Signal-Orange. */
export function Libelle({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 76 26" className={className} role="img" aria-label="Polier">
      <rect width="76" height="26" rx="13" fill="#E4530B" />
      <rect x="22" y="4" width="3" height="18" rx="1.5" fill="#FFFFFF" />
      <rect x="51" y="4" width="3" height="18" rx="1.5" fill="#FFFFFF" />
      <circle cx="38" cy="13" r="8" fill="#FFFFFF" />
      <circle cx="35" cy="10" r="2.2" fill="#E4530B" opacity="0.8" />
    </svg>
  )
}

/** Horizontales Lockup: Libelle, Wortmarke, optional der Absender. */
export function Logo({ hell, absender, className }: { hell?: boolean; absender?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <Libelle className="h-[22px] w-auto shrink-0" />
      <span className="flex flex-col leading-none">
        <span className={cn('font-sans text-[21px] font-semibold tracking-tight', hell ? 'text-white' : 'text-graphit')}>Polier</span>
        {absender && (
          <span className={cn('mt-1 text-[8.5px] font-semibold uppercase tracking-[0.22em]', hell ? 'text-white/55' : 'text-grau-hell')}>
            by BidCraft
          </span>
        )}
      </span>
    </span>
  )
}
