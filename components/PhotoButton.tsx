"use client";

import type { ReactElement } from "react";
import { IconButton } from "@/components/IconButton";
import { Icon } from "@/components/Icon";
import type { UiIconName } from "@/components/Icon";

/* PhotoButton — a control that sits on a photo: a light disc, a dark glyph, and a
   slight shadow so the disc still shows on a white background.

   It sets the look only. `className` places it and says when it shows, starting
   from a display class (`grid`, or `hidden` until a condition). */

export interface PhotoButtonProps {
  /** Required accessible label (icon-only). */
  label: string;
  icon: UiIconName;
  onClick?: () => void;
  className?: string;
}

const DISC = [
  "absolute place-items-center",
  "h-[var(--hc-arrow-size)] w-[var(--hc-arrow-size)] rounded-[var(--radius-pill)]",
  "bg-[var(--veil-light)] text-[var(--sher-dark)] shadow-[var(--shadow-photo-button)]",
  "motion-safe:transition-[opacity,background] motion-safe:duration-[var(--dur-med)] motion-safe:ease-[var(--ease-out)]",
  "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--sher-white)]",
].join(" ");

export function PhotoButton({
  label,
  icon,
  onClick,
  className = "",
}: PhotoButtonProps): ReactElement {
  return (
    <div className={`${DISC} ${className}`}>
      <IconButton label={label} onClick={onClick}>
        <Icon name={icon} size={26} />
      </IconButton>
    </div>
  );
}
