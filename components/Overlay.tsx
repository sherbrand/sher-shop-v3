"use client";

import type { ReactElement } from "react";

/* Overlay — the tinted, blurred layer between the page and anything opened over
   it. A tap on it closes what it sits behind.

   Closed, it is `invisible` as well as see-through, so the browser never blurs
   the page for a drawer nobody opened. Visibility is in the transition so the
   layer still fades out before it goes. */

export interface OverlayProps {
  open: boolean;
  onClick?: () => void;
}

export function Overlay({ open, onClick }: OverlayProps): ReactElement {
  return (
    <div
      onClick={onClick}
      className={[
        "absolute inset-0 bg-[var(--scrim)] backdrop-blur-[var(--overlay-blur)]",
        "starting:opacity-0 transition-[opacity,visibility] duration-[var(--dur-med)] ease-[var(--ease-out)]",
        open ? "visible opacity-100" : "invisible opacity-0",
      ].join(" ")}
    />
  );
}
