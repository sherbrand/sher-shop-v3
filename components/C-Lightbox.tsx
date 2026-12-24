"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactElement } from "react";
import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import type { MediaItem } from "@/components/MediaGallery";
import { PHOTO_DISC } from "@/lib/photo-disc";
import { usePhotoGestures } from "@/lib/use-photo-gestures";

/* C-Lightbox — the product photos, large, over the blurred page.

   A mouse changes photo with the arrows, a scroll or a thumb, and clicks to zoom.
   A finger swipes to change photo and pinches to zoom.

   It opens when it mounts and closes when it unmounts. It is a native modal
   <dialog>, so the browser keeps the keyboard inside it, closes it on Escape, and
   gives focus back to the photo that opened it. */

export interface LightboxProps {
  photos: MediaItem[];
  /** The photo to open on. One of `photos`. */
  start: MediaItem;
  productName: string;
  onClose: () => void;
}

// ms without a wheel event that ends one scroll. One scroll moves one photo,
// however long a trackpad keeps gliding.
const SCROLL_PAUSE = 200;
// 5 photos or fewer sit in one row or column, more in two.
const ONE_LINE = 5;

/* The photo's size is worked out once, here, from what the thumbs leave free.
   --lines is how many rows the thumbs take below the photo, or columns beside it on
   desktop. --cols is how many thumbs sit in each row.
   The desktop thumb shrinks on a short window, so six always fit in a column. */
const FRAME = [
  "[--tw:var(--lb-thumb-sm)] [--tg:var(--lb-thumb-gap-sm)]",
  "@min-[768px]:[--tw:var(--lb-thumb-lg)] @min-[768px]:[--tg:var(--lb-thumb-gap-lg)]",
  "@min-[1024px]:[--tw:min(var(--lb-thumb-lg),calc((100dvh_-_2_*_var(--lb-gap)_-_5_*_var(--tg))/8))]",
  // below desktop: the close button's strip on top, the thumb rows underneath
  "[--top:calc(var(--hc-arrow-size)_+_var(--lb-gap))]",
  "[--foot:calc(var(--lines)*var(--tw)*4/3_+_(var(--lines)_-_1)*var(--tg)_+_2*var(--lb-gap))]",
  "[--ph:min(calc(100vw*4/3),calc(100dvh_-_var(--top)_-_var(--foot)))]",
  "[--cy:calc(var(--top)_+_(100dvh_-_var(--top)_-_var(--foot))/2)]",
  // desktop: the full height of the screen, or what the thumb columns leave
  "@min-[1024px]:[--side:calc(var(--lines)*(var(--tw)_+_var(--tg))_+_var(--lb-gap-side))]",
  "@min-[1024px]:[--ph:min(100dvh,calc((100vw_-_2*var(--side))*4/3))]",
  "@min-[1024px]:[--cy:50dvh]",
  "[--pw:calc(var(--ph)*3/4)]",
].join(" ");

const ARROW = [
  PHOTO_DISC,
  "absolute top-[var(--cy)] z-[1] grid -translate-y-1/2 opacity-0",
  "motion-safe:transition-[opacity,background] motion-safe:duration-[var(--dur-med)] motion-safe:ease-[var(--ease-out)]",
  "[@media(hover:hover)]:hover:bg-[var(--sher-white)] [@media(hover:hover)]:hover:opacity-100",
  "[@media(hover:hover)]:group-has-[[data-photo]:hover]/stage:opacity-100",
  "group-has-[:focus-visible]/stage:opacity-100",
  // On touch they are a cue while a finger is down, not a button to aim at.
  "[@media(hover:none)]:pointer-events-none [@media(hover:none)]:motion-safe:duration-[var(--dur-slow)]",
  "[@media(hover:none)]:group-data-[touched]/stage:opacity-100",
].join(" ");

export function Lightbox({ photos, start, productName, onClose }: LightboxProps): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(Math.max(0, photos.indexOf(start)));
  const { stageRef, zoomed, touched, swiping, reset, onPhotoClick, stageHandlers } =
    usePhotoGestures((by) => go(index + by));

  const oneLine = photos.length <= ONE_LINE;

  const go = (next: number): void => {
    reset();
    setIndex(Math.max(0, Math.min(photos.length - 1, next)));
  };

  // The listeners below are added once, so they reach the latest render through this.
  const latest = useRef({ go, index, zoomed, onClose });
  useEffect(() => {
    latest.current = { go, index, zoomed, onClose };
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();

    let lastWheel = 0;
    // Not React's onWheel: that one is passive, so it cannot stop the page scrolling.
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const fresh = e.timeStamp - lastWheel > SCROLL_PAUSE;
      lastWheel = e.timeStamp;
      const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!fresh || !delta || e.ctrlKey || latest.current.zoomed) return;
      latest.current.go(latest.current.index + Math.sign(delta));
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "ArrowLeft") latest.current.go(latest.current.index - 1);
      if (e.key === "ArrowRight") latest.current.go(latest.current.index + 1);
      // These would scroll the page behind.
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(e.key)) {
        e.preventDefault();
      }
    };
    dialog.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      dialog.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      dialog.close();
    };
  }, []);

  // The photo that slid away can no longer hold the keyboard, so hand it to the new one.
  useEffect(() => {
    const held = document.activeElement;
    if (held === document.body || held?.closest("[inert]")) {
      stageRef.current
        ?.querySelector<HTMLElement>("[data-photo][data-active]")
        ?.focus({ preventScroll: true });
    }
  }, [index, stageRef]);

  return (
    <dialog
      ref={dialogRef}
      aria-label={`${productName} photos`}
      // Fires on the X and on Escape. The `open` check skips the close() React's double
      // effect run makes in dev.
      onClose={() => {
        if (!dialogRef.current?.open) latest.current.onClose();
      }}
      style={
        {
          "--lines": oneLine ? 1 : 2,
          "--cols": oneLine ? photos.length : Math.ceil(photos.length / 2),
        } as CSSProperties
      }
      className={[
        "fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden border-0 p-0",
        "touch-none select-none [-webkit-touch-callout:none] backdrop:bg-transparent",
        "bg-[var(--scrim)] backdrop-blur-[var(--scrim-blur)]",
        "motion-safe:transition-opacity motion-safe:duration-[var(--dur-med)] motion-safe:ease-[var(--ease-out)] starting:opacity-0",
        FRAME,
      ].join(" ")}
    >
      <div
        ref={stageRef}
        data-touched={touched ? "" : undefined}
        {...stageHandlers}
        className={[
          "group/stage absolute inset-0 overflow-hidden",
          // Desktop slides the photos inside the photo's own width, clear of the thumbs.
          zoomed
            ? ""
            : "@min-[1024px]:[clip-path:inset(0_calc(50%_-_var(--pw)/2))]",
        ].join(" ")}
      >
        <div
          style={{ "--i": index } as CSSProperties}
          className={[
            "absolute left-0 top-[calc(var(--cy)_-_var(--ph)/2)] flex h-[var(--ph)] w-full",
            "@min-[1024px]:left-[calc(50%_-_var(--pw)/2)] @min-[1024px]:w-[var(--pw)]",
            "[transform:translateX(calc(var(--i)*-100%_+_var(--swipe,0px)))]",
            swiping
              ? ""
              : "motion-safe:transition-transform motion-safe:duration-[var(--dur-slow)] motion-safe:ease-[var(--ease-out)]",
          ].join(" ")}
        >
          {photos.map((photo, i) => {
            const active = i === index;
            return (
              <div
                key={photo.src ?? i}
                inert={!active}
                className={`flex h-full w-full shrink-0 justify-center ${zoomed && !active ? "invisible" : ""}`}
              >
                <button
                  type="button"
                  data-photo
                  data-active={active ? "" : undefined}
                  onClick={onPhotoClick}
                  className={[
                    "relative block h-[var(--ph)] w-[var(--pw)] shrink-0 border-0 bg-[var(--surface-raised)] p-0",
                    "focus-visible:-outline-offset-2",
                    active
                      ? "[transform:translate(var(--x,0px),var(--y,0px))_scale(var(--z,1))]"
                      : "",
                    zoomed
                      ? "cursor-zoom-out"
                      : "cursor-zoom-in motion-safe:transition-transform motion-safe:duration-[var(--dur-med)] motion-safe:ease-[var(--ease-out)]",
                  ].join(" ")}
                >
                  {photo.src && (
                    <Image
                      src={photo.src}
                      alt={photo.alt ?? ""}
                      fill
                      draggable={false}
                      // Only the photo on screen and the two beside it load ahead.
                      loading={Math.abs(i - index) <= 1 ? "eager" : "lazy"}
                      sizes="(min-width: 1024px) 75vh, 100vw"
                      className="object-cover"
                    />
                  )}
                  {/* The sharper file for zooming, laid over the first so the photo never
                      goes blank while it loads. */}
                  {photo.src && zoomed && active && (
                    <Image
                      src={photo.src}
                      alt=""
                      fill
                      draggable={false}
                      loading="eager"
                      sizes="(min-width: 1024px) 165vh, 300vw"
                      className="object-cover"
                    />
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {photos.length > 1 && !zoomed && (
          <>
            <div
              className={`${ARROW} left-[calc(50%_-_var(--pw)/2_+_var(--space-3))] @min-[1024px]:left-[calc(50%_-_var(--pw)/2_+_var(--space-6))]`}
            >
              <IconButton label="Previous photo" onClick={() => go(index - 1)}>
                <Icon name="chevron-left" size={26} />
              </IconButton>
            </div>
            <div
              className={`${ARROW} right-[calc(50%_-_var(--pw)/2_+_var(--space-3))] @min-[1024px]:right-[calc(50%_-_var(--pw)/2_+_var(--space-6))]`}
            >
              <IconButton label="Next photo" onClick={() => go(index + 1)}>
                <Icon name="chevron-right" size={26} />
              </IconButton>
            </div>
          </>
        )}
      </div>

      {photos.length > 1 && !zoomed && (
        <div
          className={[
            "absolute left-1/2 top-[calc(var(--cy)_+_var(--ph)/2_+_var(--lb-gap))] -translate-x-1/2",
            "grid gap-[var(--tg)] [grid-template-columns:repeat(var(--cols),var(--tw))]",
            "@min-[1024px]:left-auto @min-[1024px]:right-[calc(50%_+_var(--pw)/2_+_var(--lb-gap-side))]",
            "@min-[1024px]:top-1/2 @min-[1024px]:-translate-y-1/2 @min-[1024px]:translate-x-0",
            "@min-[1024px]:[grid-template-columns:repeat(var(--lines),var(--tw))]",
          ].join(" ")}
        >
          {photos.map((photo, i) => (
            <button
              key={photo.src ?? i}
              type="button"
              aria-current={i === index ? "true" : "false"}
              aria-label={`Photo ${i + 1}`}
              onClick={() => go(i)}
              className={[
                "aspect-[var(--ratio-3-4)] cursor-pointer border-0 bg-[var(--surface-raised)] p-0",
                i === index
                  ? "shadow-[0_0_0_2px_var(--surface-page),0_0_0_4px_var(--surface-inverse)]"
                  : "",
              ].join(" ")}
            >
              {typeof photo.thumb === "string" && (
                // eslint-disable-next-line @next/next/no-img-element -- thumbs come from the Shopify CDN, sized by the caller
                <img
                  src={photo.thumb}
                  alt=""
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              )}
            </button>
          ))}
        </div>
      )}

      <div
        className={`${PHOTO_DISC} absolute right-[var(--space-3)] top-[var(--space-3)] grid @min-[1024px]:right-[var(--space-6)] @min-[1024px]:top-[var(--space-6)] [@media(hover:hover)]:hover:bg-[var(--sher-white)]`}
      >
        <IconButton label="Close photos" onClick={() => dialogRef.current?.close()}>
          <Icon name="close" size={26} />
        </IconButton>
      </div>
    </dialog>
  );
}
