"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent, PointerEvent, RefObject } from "react";

/* How the lightbox moves: change photo, zoom, and look around.

   Mouse:  scroll changes photo, click zooms, moving looks around.
   Touch:  swipe changes photo, pinch or double-tap zooms, a drag looks around.
   Keys:   left and right change photo. Zoomed in, all four look around.

   What a pointer does is read off each event, so a laptop with a touch screen gets
   both. Positions are written straight to the DOM: a finger moves the photo every
   frame, and going through React would redraw every photo each time. */

const CLICK_ZOOM = 2.2;
const MAX_ZOOM = 4;
// Below this a pinch counts as "back to full size".
const MIN_ZOOM = 1.05;
// Matches --swipe-commit: finger travel that changes the photo.
const SWIPE_COMMIT = 56;
const TAP_SLOP = 10;
const DOUBLE_TAP_MS = 300;
const KEY_STEP = 80;
// One scroll moves one photo, however long the trackpad keeps coasting.
const WHEEL_REST_MS = 600;
const WHEEL_GAP_MS = 120;

interface Point {
  x: number;
  y: number;
}

export interface PhotoZoom {
  index: number;
  zoomed: boolean;
  /** A finger is on the photo. */
  touched: boolean;
  /** Show photo `i` at full size. */
  goTo: (i: number) => void;
  zoomOut: () => void;
  surfaceHandlers: {
    onClick: (e: MouseEvent<HTMLElement>) => void;
    onPointerDown: (e: PointerEvent<HTMLElement>) => void;
    onPointerMove: (e: PointerEvent<HTMLElement>) => void;
    onPointerUp: (e: PointerEvent<HTMLElement>) => void;
    onPointerCancel: (e: PointerEvent<HTMLElement>) => void;
  };
  frameHandlers: {
    onPointerMove: (e: PointerEvent<HTMLElement>) => void;
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  };
}

const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));

/** `frameRef` is the whole screen, `railRef` the row of photos inside it. */
export function usePhotoZoom(
  frameRef: RefObject<HTMLElement | null>,
  railRef: RefObject<HTMLElement | null>,
  count: number,
): PhotoZoom {
  const [index, setIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [touched, setTouched] = useState(false);
  const at = useRef(0);
  const view = useRef({ z: 1, x: 0, y: 0 });
  const fingers = useRef(new Map<number, Point>());
  // The gesture in progress. `pinched` stops a pinch from ending as a swipe.
  const gesture = useRef({ dx: 0, dy: 0, pinched: false });
  const lastTap = useRef(0);

  const slide = useCallback(
    (dx = 0): void => {
      const rail = railRef.current;
      if (!rail) return;
      // While a finger holds the row it follows at once; let go and it glides.
      rail.style.transition = dx ? "none" : "";
      rail.style.transform = `translateX(calc(${-at.current * 100}% + ${dx}px))`;
    },
    [railRef],
  );

  /* Zoom and position. The photo cannot be pulled past its own edge, so it always
     covers the screen on any side it is big enough to reach. */
  const place = useCallback(
    (z: number, x: number, y: number): void => {
      const cell = railRef.current?.children[at.current] as HTMLElement | undefined;
      const rail = railRef.current?.parentElement?.getBoundingClientRect();
      const frame = frameRef.current;
      if (!cell || !rail || !frame) return;
      const next = clamp(z, 1, MAX_ZOOM);
      const bound = (pos: number, size: number, start: number, screen: number): number => {
        // How far the photo's resting middle is from the middle of the screen.
        const rest = start + size / 2 - screen / 2;
        const reach = Math.max(Math.abs(rest), (size * next - screen) / 2);
        return clamp(rest + pos, -reach, reach) - rest;
      };
      const v =
        next === 1
          ? { z: 1, x: 0, y: 0 }
          : {
              z: next,
              x: bound(x, rail.width, rail.left, frame.clientWidth),
              y: bound(y, rail.height, rail.top, frame.clientHeight),
            };
      view.current = v;
      cell.style.transform = v.z === 1 ? "" : `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
      setZoomed(v.z > 1);
    },
    [frameRef, railRef],
  );

  const zoomOut = useCallback((): void => place(1, 0, 0), [place]);

  /** Zoom to `z`, keeping whatever was under `from` under `to`. */
  const zoomAt = (z: number, from: Point, to: Point = from): void => {
    const rail = railRef.current?.parentElement?.getBoundingClientRect();
    if (!rail) return;
    const v = view.current;
    const next = clamp(z, 1, MAX_ZOOM);
    const cx = rail.left + rail.width / 2;
    const cy = rail.top + rail.height / 2;
    place(
      next,
      to.x - cx - ((from.x - cx - v.x) * next) / v.z,
      to.y - cy - ((from.y - cy - v.y) * next) / v.z,
    );
  };

  /** The mouse's place on the screen picks the part of the photo shown there. */
  const look = (e: { clientX: number; clientY: number }): void => {
    const rail = railRef.current?.parentElement;
    const frame = frameRef.current;
    if (!rail || !frame) return;
    const { z } = view.current;
    const along = (mouse: number, screen: number, size: number): number =>
      -(mouse / screen - 0.5) * Math.max(0, size * z - screen);
    place(
      z,
      along(e.clientX, frame.clientWidth, rail.clientWidth),
      along(e.clientY, frame.clientHeight, rail.clientHeight),
    );
  };

  const goTo = useCallback(
    (i: number): void => {
      zoomOut();
      at.current = clamp(i, 0, count - 1);
      setIndex(at.current);
      slide();
    },
    [count, slide, zoomOut],
  );

  /* A native listener: React's own wheel handler cannot cancel the scroll, and a
     sideways trackpad scroll would otherwise take the browser back a page. */
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    let moved = 0;
    let last = 0;
    let size = 0;
    const onWheel = (e: WheelEvent): void => {
      // Ctrl + wheel is the browser's own page zoom.
      if (e.ctrlKey) return;
      e.preventDefault();
      const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      const now = performance.now();
      // Coasting only ever slows down, so a pause or a push is a new scroll.
      const fresh = now - last > WHEEL_GAP_MS || Math.abs(delta) > size;
      last = now;
      size = Math.abs(delta);
      if (view.current.z > 1 || !fresh || size < 4 || now - moved < WHEEL_REST_MS) return;
      moved = now;
      goTo(at.current + Math.sign(delta));
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, [frameRef, goTo]);

  const lift = (e: PointerEvent<HTMLElement>, commit: boolean): void => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size) return;
    setTouched(false);
    const { dx, dy, pinched } = gesture.current;
    if (view.current.z > 1 && view.current.z < MIN_ZOOM) zoomOut();
    const still = commit && !pinched && Math.hypot(dx, dy) < TAP_SLOP;
    if (still) {
      const now = performance.now();
      if (now - lastTap.current < DOUBLE_TAP_MS) {
        lastTap.current = 0;
        if (view.current.z > 1) zoomOut();
        else zoomAt(CLICK_ZOOM, { x: e.clientX, y: e.clientY });
      } else lastTap.current = now;
      slide();
      return;
    }
    const swiped = commit && !pinched && view.current.z === 1 && Math.abs(dx) > SWIPE_COMMIT;
    if (swiped) goTo(at.current - Math.sign(dx));
    else slide();
  };

  return {
    index,
    zoomed,
    touched,
    goTo,
    zoomOut,
    surfaceHandlers: {
      onClick: (e): void => {
        // A finger's tap also fires a click. Its zoom is the double-tap in `lift`.
        const { pointerType } = e.nativeEvent as globalThis.PointerEvent;
        if (pointerType && pointerType !== "mouse") return;
        if (view.current.z > 1) return zoomOut();
        view.current.z = CLICK_ZOOM;
        // detail 0 is the keyboard: no mouse position to look at.
        if (e.detail === 0) place(CLICK_ZOOM, 0, 0);
        else look(e);
      },
      onPointerDown: (e): void => {
        if (e.pointerType === "mouse") return;
        // Keep the gesture if the finger slides off the photo.
        e.currentTarget.setPointerCapture(e.pointerId);
        if (!fingers.current.size) gesture.current = { dx: 0, dy: 0, pinched: false };
        fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (fingers.current.size > 1) gesture.current.pinched = true;
        setTouched(true);
      },
      onPointerMove: (e): void => {
        const from = fingers.current.get(e.pointerId);
        if (!from) return;
        const to = { x: e.clientX, y: e.clientY };
        const v = view.current;
        if (fingers.current.size === 1) {
          gesture.current.dx += to.x - from.x;
          gesture.current.dy += to.y - from.y;
          if (v.z > 1) place(v.z, v.x + to.x - from.x, v.y + to.y - from.y);
          else if (!gesture.current.pinched) slide(gesture.current.dx);
        } else {
          slide();
          const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
          if (other) {
            const spread = (p: Point): number => Math.hypot(p.x - other.x, p.y - other.y) || 1;
            const middle = (p: Point): Point => ({
              x: (p.x + other.x) / 2,
              y: (p.y + other.y) / 2,
            });
            zoomAt((v.z * spread(to)) / spread(from), middle(from), middle(to));
          }
        }
        fingers.current.set(e.pointerId, to);
      },
      onPointerUp: (e): void => lift(e, true),
      onPointerCancel: (e): void => lift(e, false),
    },
    frameHandlers: {
      onPointerMove: (e): void => {
        if (e.pointerType === "mouse" && view.current.z > 1) look(e);
      },
      onKeyDown: (e): void => {
        const x = { ArrowLeft: -1, ArrowRight: 1 }[e.key] ?? 0;
        const y = { ArrowUp: -1, ArrowDown: 1 }[e.key] ?? 0;
        if (!x && !y) return;
        e.preventDefault();
        const v = view.current;
        if (v.z > 1) place(v.z, v.x - x * KEY_STEP, v.y - y * KEY_STEP);
        else if (x) goTo(at.current + x);
      },
    },
  };
}
