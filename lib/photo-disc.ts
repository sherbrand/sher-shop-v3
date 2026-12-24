/* The round control that sits on a photo: the carousel arrows, and the lightbox's
   arrows and close button. Only the look lives here. Each component adds its own
   position, and when the control shows. */
export const PHOTO_DISC = [
  "h-[var(--hc-arrow-size)] w-[var(--hc-arrow-size)] place-items-center",
  "rounded-[var(--radius-pill)] bg-[var(--veil-light)] text-[var(--sher-dark)] shadow-[var(--shadow-disc)]",
].join(" ");
