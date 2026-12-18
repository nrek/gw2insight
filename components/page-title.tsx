import type { ReactNode } from "react";

// The shell supplies the desktop heading on these routes.
export function MobilePageTitle({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h1 className={`font-display text-4xl text-paper md:hidden ${className}`}>{children}</h1>;
}
