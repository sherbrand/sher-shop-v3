import { useRef, useState } from "react";
import type { MouseEvent, PointerEvent, RefObject } from "react";

/* The lightbox's gestures: zoom, look around, swipe and pinch.

   It writes the photo's position to CSS variables on the stage (--x, --y, --z, and
   --swipe for the row of photos), so a moving finger never re-renders the page. The
   photo on screen is the [data-photo][data-active] element inside the stage. */

// How far one click zooms in, and how far a pinch can go.
const CLICK_ZOOM = 2.2;
const MAX_ZOOM = 4;
// A pinch let go below this returns to the whole photo.
const MIN_ZOOM = 1.05;
// px of swipe that moves to the next photo. Same distance as --swipe-commit.
const SWIPE_COMMIT = 56;

interface View {
  z: number;
  x: number;
  y: number;
}

/* Where the fingers were, and how the photo sat, when a gesture began or a finger
   joined or left it. */
interface Grip extends View {
  midX: number;
  midY: number;
  spread: number;
}

const WHOLE: View = { z: 1, x: 0, y: 0 };

export interface PhotoGestures {
  stageRef: RefObject<HTMLDivElement | null>;
  zoomed: boolean;
  /** A finger is down. */
  touched: boolean;
  swiping: boolean;
  /** Back to the whole photo. */
  reset: () => void;
  onPhotoClick: (e: MouseEvent) => void;
  /** Spread on the stage. */
  stageHandlers: Record<
    "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel",
    (e: PointerEvent) => void
  >;
}

/** `onStep` moves to the next photo (1) or the one before (-1) after a swipe. */
export function usePhotoGestures(onStep: (by: number) => void): PhotoGestures {
  const stageRef = useRef<HTMLDivElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const [touched, setTouched] = useState(false);
  const [swiping, setSwiping] = useState(false);

  // Live gesture state. It changes on every frame, so it stays out of React.
  const view = useRef<View>(WHOLE);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const grip = useRef<Grip | null>(null);
  const swipe = useRef(0);
  const lastPointer = useRef("mouse");

  const setVar = (name: string, value: string): void =>
    stageRef.current?.style.setProperty(name, value);

  /* The screen, and where the whole photo sits in it. Its middle is the center across,
     but not down: on tablet and mobile the thumbs push it up. */
  const measure = (): { vw: number; vh: number; w: number; h: number; midY: number } | null => {
    const stage = stageRef.current;
    const photo = stage?.querySelector<HTMLElement>("[data-photo][data-active]");
    if (!stage || !photo) return null;
    const row = photo.offsetParent as HTMLElement;
    const h = photo.offsetHeight;
    return {
      vw: stage.clientWidth,
      vh: stage.clientHeight,
      w: photo.offsetWidth,
      h,
      midY: row.offsetTop + photo.offsetTop + h / 2,
    };
  };

  /* Moves the photo, but never past its own edges. A photo smaller than the screen
     stays inside the screen. */
  const show = ({ z, x, y }: View): void => {
    const at = measure();
    if (!at) return;
    const hold = (value: number, a: number, b: number): number =>
      Math.min(Math.max(value, Math.min(a, b)), Math.max(a, b));
    const reachX = (at.w * z - at.vw) / 2;
    view.current =
      z === 1
        ? WHOLE
        : {
            z,
            x: hold(x, -reachX, reachX),
            y: hold(y, (at.h * z) / 2 - at.midY, at.vh - at.midY - (at.h * z) / 2),
          };
    setVar("--x", `${view.current.x}px`);
    setVar("--y", `${view.current.y}px`);
    setVar("--z", `${view.current.z}`);
    setZoomed(z > 1);
  };

  /* Does nothing on a photo that is already whole. show() measures the page, and
     measuring right after a swipe makes the photo jump back before it slides. */
  const reset = (): void => {
    if (view.current.z > 1) show(WHOLE);
  };

  // --- Mouse: click to zoom, move to look around ---

  const look = (e: MouseEvent, z: number): void => {
    const at = measure();
    if (!at) return;
    // 0 at the left or top edge of the screen, 1 at the other. The photo's own edges
    // line up with the screen's at each end.
    const across = e.clientX / at.vw;
    const down = e.clientY / at.vh;
    const overX = Math.max(0, at.w * z - at.vw);
    const overY = at.h * z - at.vh;
    show({
      z,
      x: overX * (0.5 - across),
      y: overY > 0 ? (at.h * z) / 2 - at.midY - overY * down : 0,
    });
  };

  const onPhotoClick = (e: MouseEvent): void => {
    // A tap also ends in a click. Touch zooms with a pinch, so skip it. A click with
    // no detail came from the keyboard.
    if (e.detail > 0 && lastPointer.current !== "mouse") return;
    if (view.current.z > 1) reset();
    else if (e.detail > 0) look(e, CLICK_ZOOM);
    else show({ ...WHOLE, z: CLICK_ZOOM });
  };

  // --- Touch: one finger swipes, or moves a zoomed photo. Two pinch. ---

  // The point between the fingers, measured from the photo's middle.
  const reach = (): Omit<Grip, keyof View> => {
    const [a, b = a] = [...fingers.current.values()];
    const at = measure();
    return {
      midX: (a.x + b.x) / 2 - (at?.vw ?? 0) / 2,
      midY: (a.y + b.y) / 2 - (at?.midY ?? 0),
      spread: Math.hypot(a.x - b.x, a.y - b.y),
    };
  };

  const regrip = (): void => {
    grip.current = fingers.current.size ? { ...view.current, ...reach() } : null;
  };

  const setSwipe = (px: number): void => {
    swipe.current = px;
    setVar("--swipe", `${px}px`);
  };

  const onPointerDown = (e: PointerEvent): void => {
    lastPointer.current = e.pointerType;
    if (e.pointerType === "mouse") return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setSwipe(0);
    regrip();
    setTouched(true);
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === "mouse") {
      if (view.current.z > 1) look(e, view.current.z);
      return;
    }
    const from = grip.current;
    if (!from || !fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = reach();

    if (fingers.current.size === 1 && view.current.z === 1) {
      setSwiping(true);
      setSwipe(now.midX - from.midX);
      return;
    }
    // Zoom around the point between the fingers, and follow it as it moves.
    const pinch = from.spread > 0 ? now.spread / from.spread : 1;
    const z = Math.max(1, Math.min(MAX_ZOOM, from.z * pinch));
    show({
      z,
      x: now.midX - (from.midX - from.x) * (z / from.z),
      y: now.midY - (from.midY - from.y) * (z / from.z),
    });
  };

  const onPointerEnd = (e: PointerEvent): void => {
    if (!fingers.current.delete(e.pointerId)) return;
    regrip();
    if (fingers.current.size) return;
    setTouched(false);
    setSwiping(false);
    const moved = swipe.current;
    setSwipe(0);
    if (view.current.z > 1) {
      if (view.current.z < MIN_ZOOM) show(WHOLE);
    } else if (e.type === "pointerup" && Math.abs(moved) > SWIPE_COMMIT) {
      onStep(-Math.sign(moved));
    }
  };

  return {
    stageRef,
    zoomed,
    touched,
    swiping,
    reset,
    onPhotoClick,
    stageHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
    },
  };
}
