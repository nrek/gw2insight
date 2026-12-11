/**
 * Dark chat-bubble tooltip for text-only hovers — the app-wide replacement
 * for native `title` attributes. The parent element must be positioned
 * (`relative` or `absolute`) and carry the `group` class; the bubble pops
 * above it on hover or keyboard focus within. Ancestors must not clip
 * overflow, and screen-reader text stays the parent's job (aria-label or an
 * sr-only span), since the bubble is display-hidden until hover.
 */
export function TipBubble({ children }: { children: React.ReactNode }) {
  return (
    <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 hidden -translate-x-1/2 group-hover:block group-focus-within:block">
      <span className="relative block rounded-lg border border-line bg-overlay px-2.5 py-1.5 text-xs whitespace-nowrap text-paper shadow-lg">
        {children}
        <span
          className="absolute top-full left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border-r border-b border-line bg-overlay"
          aria-hidden
        />
      </span>
    </span>
  );
}
