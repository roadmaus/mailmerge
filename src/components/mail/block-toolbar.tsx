import { BLOCK_TYPE_LABELS, type MailBlockType } from '@/lib/mail-blocks'

/* ─── Miniature visual previews ─── */
/* Each preview is a tiny schematic that resembles the actual email block output.
   Rendered as pure SVG for crispness at any size. */

function PreviewHeader() {
  return (
    <svg viewBox="0 0 120 64" className="w-full h-full" fill="none">
      {/* logo placeholder */}
      <rect x="42" y="8" width="36" height="10" rx="2" fill="currentColor" opacity=".18" />
      {/* headline */}
      <rect x="20" y="26" width="80" height="6" rx="1.5" fill="currentColor" opacity=".45" />
      {/* subtitle */}
      <rect x="32" y="38" width="56" height="4" rx="1" fill="currentColor" opacity=".22" />
      {/* thin accent bar */}
      <rect x="48" y="50" width="24" height="2" rx="1" fill="currentColor" opacity=".12" />
    </svg>
  )
}

function PreviewText() {
  return (
    <svg viewBox="0 0 120 64" className="w-full h-full" fill="none">
      <rect x="12" y="12" width="96" height="4" rx="1" fill="currentColor" opacity=".38" />
      <rect x="12" y="22" width="88" height="4" rx="1" fill="currentColor" opacity=".28" />
      <rect x="12" y="32" width="92" height="4" rx="1" fill="currentColor" opacity=".22" />
      <rect x="12" y="42" width="60" height="4" rx="1" fill="currentColor" opacity=".16" />
    </svg>
  )
}

function PreviewImage() {
  return (
    <svg viewBox="0 0 120 64" className="w-full h-full" fill="none">
      <rect x="10" y="6" width="100" height="52" rx="3" fill="currentColor" opacity=".08" stroke="currentColor" strokeOpacity=".15" strokeWidth=".8" />
      {/* mountain landscape icon */}
      <path d="M35 42 L50 24 L62 36 L70 28 L88 42Z" fill="currentColor" opacity=".15" />
      {/* sun */}
      <circle cx="78" cy="20" r="6" fill="currentColor" opacity=".12" />
    </svg>
  )
}

function PreviewButton() {
  return (
    <svg viewBox="0 0 120 64" className="w-full h-full" fill="none">
      {/* context lines above */}
      <rect x="24" y="10" width="72" height="3" rx="1" fill="currentColor" opacity=".12" />
      <rect x="30" y="17" width="60" height="3" rx="1" fill="currentColor" opacity=".08" />
      {/* button */}
      <rect x="30" y="28" width="60" height="18" rx="4" fill="currentColor" opacity=".35" />
      <rect x="44" y="35" width="32" height="4" rx="1" fill="var(--background, #fff)" opacity=".9" />
      {/* context line below */}
      <rect x="28" y="54" width="64" height="3" rx="1" fill="currentColor" opacity=".08" />
    </svg>
  )
}

function PreviewDivider() {
  return (
    <svg viewBox="0 0 120 64" className="w-full h-full" fill="none">
      {/* ghost content above */}
      <rect x="16" y="14" width="88" height="3" rx="1" fill="currentColor" opacity=".1" />
      <rect x="16" y="21" width="70" height="3" rx="1" fill="currentColor" opacity=".07" />
      {/* divider line */}
      <line x1="16" y1="33" x2="104" y2="33" stroke="currentColor" strokeOpacity=".35" strokeWidth="1.2" />
      {/* ghost content below */}
      <rect x="16" y="42" width="82" height="3" rx="1" fill="currentColor" opacity=".1" />
      <rect x="16" y="49" width="64" height="3" rx="1" fill="currentColor" opacity=".07" />
    </svg>
  )
}

function PreviewSpacer() {
  return (
    <svg viewBox="0 0 120 64" className="w-full h-full" fill="none">
      {/* content above */}
      <rect x="16" y="8" width="88" height="3" rx="1" fill="currentColor" opacity=".15" />
      <rect x="16" y="15" width="72" height="3" rx="1" fill="currentColor" opacity=".1" />
      {/* spacing indicator arrows */}
      <path d="M60 26 L56 30 L64 30Z" fill="currentColor" opacity=".2" />
      <path d="M60 42 L56 38 L64 38Z" fill="currentColor" opacity=".2" />
      {/* dashed guide */}
      <line x1="40" y1="34" x2="80" y2="34" stroke="currentColor" strokeOpacity=".12" strokeWidth=".8" strokeDasharray="3 2" />
      {/* content below */}
      <rect x="16" y="50" width="80" height="3" rx="1" fill="currentColor" opacity=".15" />
      <rect x="16" y="57" width="66" height="3" rx="1" fill="currentColor" opacity=".1" />
    </svg>
  )
}

function PreviewFooter() {
  return (
    <svg viewBox="0 0 120 64" className="w-full h-full" fill="none">
      {/* top border */}
      <line x1="16" y1="12" x2="104" y2="12" stroke="currentColor" strokeOpacity=".15" strokeWidth=".8" />
      {/* address lines */}
      <rect x="30" y="20" width="60" height="3" rx="1" fill="currentColor" opacity=".2" />
      <rect x="36" y="28" width="48" height="3" rx="1" fill="currentColor" opacity=".15" />
      {/* link */}
      <rect x="42" y="38" width="36" height="3" rx="1" fill="currentColor" opacity=".25" />
      {/* unsubscribe */}
      <rect x="38" y="50" width="44" height="2.5" rx="1" fill="currentColor" opacity=".1" />
    </svg>
  )
}

const BLOCK_PREVIEWS: Record<MailBlockType, React.ReactNode> = {
  header: <PreviewHeader />,
  text: <PreviewText />,
  image: <PreviewImage />,
  button: <PreviewButton />,
  divider: <PreviewDivider />,
  spacer: <PreviewSpacer />,
  footer: <PreviewFooter />,
}

const CONTENT_BLOCKS: MailBlockType[] = ['header', 'text', 'image', 'button']
const LAYOUT_BLOCKS: MailBlockType[] = ['divider', 'spacer', 'footer']

type Props = {
  onAddBlock: (type: MailBlockType) => void
}

export function BlockToolbar({ onAddBlock }: Props) {
  return (
    <div className="space-y-5">
      <Section label="Inhalt" blocks={CONTENT_BLOCKS} onAdd={onAddBlock} />
      <Section label="Layout" blocks={LAYOUT_BLOCKS} onAdd={onAddBlock} />
    </div>
  )
}

function Section({ label, blocks, onAdd }: { label: string; blocks: MailBlockType[]; onAdd: (t: MailBlockType) => void }) {
  return (
    <div className="space-y-2">
      <h3 className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">{label}</h3>
      <div className="grid grid-cols-2 gap-2">
        {blocks.map((type) => (
          <button
            key={type}
            onClick={() => onAdd(type)}
            className="group relative flex flex-col items-center gap-1 rounded-lg border border-border/60 bg-card p-1.5 pb-1
              text-muted-foreground transition-all duration-150
              hover:border-foreground/20 hover:bg-accent/50 hover:text-foreground hover:shadow-sm
              active:scale-[.97]"
          >
            <div className="aspect-[120/64] w-full">{BLOCK_PREVIEWS[type]}</div>
            <span className="text-[10px] leading-none font-medium">{BLOCK_TYPE_LABELS[type]}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
