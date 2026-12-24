"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactElement } from "react";
import Image from "next/image";
import type { MediaItem } from "@/components/MediaGallery";
import { Overlay } from "@/components/Overlay";
import { PhotoButton } from "@/components/PhotoButton";
import { usePhotoZoom } from "@/lib/use-photo-zoom";

/* C-Lightbox — the product's photos, large, over the page. Photos only: the caller
   leaves the video out.

   A native <dialog>, so the browser closes it on Escape, keeps the keyboard inside
   it, and hands focus back to the photo that opened it.

   `openAt` opens it. The dialog closes itself, then `onClose` tells the caller. */

export interface LightboxProps {
  photos: MediaItem[];
  /** The photo to open on, counted from 0. Null while it is closed. */
  openAt: number | null;
  onClose: () => void;
}

/* The dialog itself only holds the screen. It must not fade: a see-through parent
   stops the Overlay from blurring the page. Its parts fade instead, and the
   `discrete` transition keeps them on screen until they have. */
const DIALOG = [
  "group/lb fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden",
  "border-none bg-transparent p-0 text-[var(--text-strong)] backdrop:bg-transparent",
  "transition-[display,overlay] transition-discrete duration-[var(--dur-med)]",
].join(" ");

/* Sizes, all worked out from the screen so every thumbnail shows and none covers the
   photo. `--lines` is how many rows or columns the thumbnails take.
   Below 1024px the photo gives up the X's height above it and the thumbnails' below.
   From 1024px it gives up their width, on both sides so it stays in the middle.
   The dvh and vw caps shrink the thumbnails on a very small screen, like a phone on
   its side. */
const FRAME = [
  "pointer-events-none absolute inset-0 flex items-center justify-center",
  "pt-[var(--lb-top)] pb-[var(--below)]",
  "[--gap:var(--lb-gap-sm)] [--thumb:min(var(--lb-thumb-sm),8dvh,13.5vw)]",
  "min-[768px]:[--gap:var(--lb-gap-lg)] min-[768px]:[--thumb:min(var(--lb-thumb-lg),8dvh)]",
  "[--below:calc(var(--lines)*var(--thumb)*4/3_+_(var(--lines)_-_1)*var(--gap)_+_2*var(--lb-pad))]",
  "[--photo:min(100vw,calc((100dvh_-_var(--lb-top)_-_var(--below))*3/4))]",
  "min-[1024px]:p-0 min-[1024px]:[--thumb:min(var(--lb-thumb-lg),10dvh)]",
  "min-[1024px]:[--beside:calc(var(--lines)*var(--thumb)_+_(var(--lines)_-_1)*var(--gap)_+_var(--lb-side)_+_var(--lb-pad))]",
  "min-[1024px]:[--photo:min(75dvh,calc(100vw_-_2*var(--beside)))]",
].join(" ");

const FADE =
  "transition-opacity duration-[var(--dur-med)] ease-[var(--ease-out)] starting:opacity-0";

const THUMBS = [
  "pointer-events-auto absolute left-1/2 top-full mt-[var(--lb-pad)] grid w-max -translate-x-1/2 gap-[var(--gap)]",
  "[grid-template-columns:repeat(var(--across),var(--thumb))]",
  "min-[1024px]:left-auto min-[1024px]:right-full min-[1024px]:top-1/2 min-[1024px]:mt-0 min-[1024px]:mr-[var(--lb-side)]",
  "min-[1024px]:translate-x-0 min-[1024px]:-translate-y-1/2",
  "min-[1024px]:[grid-template-columns:repeat(var(--lines),var(--thumb))]",
].join(" ");

const THUMB = [
  "aspect-[var(--ratio-3-4)] w-full cursor-pointer border-none p-0",
  "bg-[var(--surface-raised)] bg-cover bg-center",
  "aria-[current=true]:shadow-[0_0_0_2px_var(--surface-page),0_0_0_4px_var(--sher-dark)]",
  // Clear of the ring above, so focus still shows on the current thumbnail.
  "aria-[current=true]:focus-visible:outline-offset-[5px]",
].join(" ");

/* On a mouse the arrows show over the photo. On touch they are a cue while a finger
   is down, not something to aim at, so the finger goes through them to the photo. */
const ARROW = [
  "grid top-1/2 -translate-y-1/2 opacity-0",
  "[@media(hover:hover)_and_(pointer:fine)]:group-hover/photo:opacity-100",
  "group-has-[:focus-visible]/photo:opacity-100",
  "[@media(hover:none)]:pointer-events-none",
  "[@media(hover:none)]:motion-safe:duration-[var(--dur-slow)]",
  "group-data-[touched]/photo:opacity-100",
].join(" ");

export function Lightbox({ photos, openAt, onClose }: LightboxProps): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  // Nothing loads until the first open. After that the photos stay, so they can fade out.
  const [used, setUsed] = useState(false);
  const open = openAt !== null;
  const count = photos.length;
  const { index, zoomed, touched, goTo, zoomOut, surfaceHandlers, frameHandlers } =
    usePhotoZoom(dialogRef, railRef, count);

  useLayoutEffect(() => {
    if (openAt === null) return;
    setUsed(true);
    dialogRef.current?.showModal();
  }, [openAt]);

  // Waits for `used`, so the row of photos is there to be moved.
  useLayoutEffect(() => {
    if (used && openAt !== null) goTo(openAt);
  }, [used, openAt, goTo]);

  // Hold the page still behind it. On <html>, since <body> is a size container.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, [open]);

  const close = (): void => dialogRef.current?.close();
  const lines = count > 5 ? 2 : 1;
  const across = Math.ceil(count / lines);
  const fade = `${FADE} ${open ? "opacity-100" : "opacity-0"}`;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Product photos"
      onClose={onClose}
      className={`${DIALOG} ${zoomed ? "cursor-zoom-out" : ""}`}
      {...frameHandlers}
    >
      <Overlay open={open} onClick={zoomed ? zoomOut : close} />
      <PhotoButton
        label="Close photos"
        icon="close"
        onClick={close}
        className={`grid right-[12px] top-[12px] z-[1] min-[1024px]:right-[32px] min-[1024px]:top-[28px] ${fade}`}
      />
      {used && (
        <div
          style={{ "--lines": lines, "--across": across } as CSSProperties}
          className={`${FRAME} ${fade}`}
        >
          <div className="relative aspect-[var(--ratio-3-4)] w-[var(--photo)] shrink-0">
            <div
              data-touched={touched ? "" : undefined}
              className="group/photo pointer-events-auto absolute inset-0"
            >
              <div
                {...surfaceHandlers}
                className={`absolute inset-0 touch-none select-none ${zoomed ? "cursor-zoom-out" : "cursor-zoom-in overflow-hidden"}`}
              >
                <div
                  ref={railRef}
                  className="flex h-full motion-safe:transition-transform motion-safe:duration-[var(--dur-slow)] motion-safe:ease-[var(--ease-out)]"
                >
                  {photos.map((photo, i) => (
                    <div
                      key={photo.src}
                      aria-hidden={i !== index}
                      className={`relative h-full w-full shrink-0 bg-[var(--surface-raised)] ${
                        zoomed
                          ? i === index
                            ? ""
                            : "invisible"
                          : "motion-safe:transition-transform motion-safe:duration-[var(--dur-med)] motion-safe:ease-[var(--ease-out)]"
                      }`}
                    >
                      <Image
                        src={photo.src ?? ""}
                        alt={photo.alt ?? ""}
                        fill
                        // Zoomed in, ask for the sharpest file there is.
                        sizes={
                          zoomed && i === index ? "200vw" : "(min-width: 1024px) 75vh, 100vw"
                        }
                        draggable={false}
                        className="object-cover"
                      />
                    </div>
                  ))}
                </div>
                {/* The keyboard's way to zoom. A click on it reaches the surface. */}
                <button
                  type="button"
                  aria-label={zoomed ? "Zoom out" : "Zoom in"}
                  className="absolute inset-0 cursor-[inherit] border-none bg-transparent p-0 focus-visible:-outline-offset-4"
                />
              </div>
              {count > 1 && (
                <div className={zoomed ? "invisible" : ""}>
                  <PhotoButton
                    label="Previous photo"
                    icon="chevron-left"
                    onClick={() => goTo(index - 1)}
                    className={`${ARROW} left-[10px] min-[1024px]:left-[26px]`}
                  />
                  <PhotoButton
                    label="Next photo"
                    icon="chevron-right"
                    onClick={() => goTo(index + 1)}
                    className={`${ARROW} right-[10px] min-[1024px]:right-[26px]`}
                  />
                </div>
              )}
            </div>
            {count > 1 && (
              <div className={`${THUMBS} ${zoomed ? "invisible" : ""}`}>
                {photos.map((photo, i) => (
                  <button
                    key={photo.src}
                    type="button"
                    aria-current={i === index ? "true" : "false"}
                    aria-label={`Photo ${i + 1}`}
                    onClick={() => goTo(i)}
                    className={THUMB}
                    style={
                      typeof photo.thumb === "string"
                        ? { backgroundImage: `url(${photo.thumb})` }
                        : undefined
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
