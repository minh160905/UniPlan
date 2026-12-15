// Lucian UX/UI Prompt #435 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#435
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import type { Ref } from "react";
import type { CSSVariables } from "../ui-types";
import { reducedMotion } from "./motion";
import "./toasts.css";

const H = 56, GAP = 8, LIFE = 4500, MAX = 3;

export interface ToastInput {
  text: string;
  failed?: boolean;
  /** Shows "Hoàn tác". Resolve true once the change is really undone. */
  undo?: () => Promise<boolean>;
}
export interface ToastsHandle {
  push: (toast: ToastInput) => void;
}
interface Toast extends ToastInput {
  id: number;
  gone?: boolean;
  dir?: number;
  velocity?: number;
  quiet?: boolean;
}

export function Toasts({ ref }: { ref: Ref<ToastsHandle> }) {
  const [list, setList] = useState<Toast[]>([]);
  const [open, setOpen] = useState(false);
  const next = useRef(0);
  const region = useRef<HTMLElement>(null);
  const leaving = useRef(0);
  const cameFrom = useRef<EventTarget | null>(null);
  const live = list.filter((toast) => !toast.gone);

  useImperativeHandle(ref, () => ({
    push: (toast) => {
      const id = next.current++;
      setList((current) => {
        const kept = current.filter((item) => !item.gone);
        const oldest = kept.length >= MAX ? kept[0]?.id : null;
        return [
          ...current.map((item) => (item.id === oldest ? { ...item, gone: true, quiet: true } : item)),
          { ...toast, id },
        ];
      });
    },
  }), []);
  useEffect(() => () => window.clearTimeout(leaving.current), []);
  const empty = !live.length;
  useEffect(() => { if (empty) setOpen(false); }, [empty]);

  const dismiss = (id: number, how: Partial<Toast> = {}) => {
    const card = region.current?.querySelector(`[data-toast="${id}"]`);
    if (card?.contains(document.activeElement)) {
      const other = live.filter((toast) => toast.id !== id).at(-1);
      const target = other
        ? region.current?.querySelector<HTMLElement>(`[data-toast="${other.id}"] .u435-x`)
        : cameFrom.current;
      if (target instanceof HTMLElement && target.isConnected) target.focus({ preventScroll: true });
    }
    setList((current) => current.map((toast) => (toast.id === id ? { ...toast, ...how, gone: true } : toast)));
  };
  if (!list.length) return null;
  return (
    <section
      ref={region}
      className={`u435 ${open ? "is-open" : ""}`}
      aria-label="Kết quả thao tác"
      style={{ height: open && live.length > 1 ? live.length * H + (live.length - 1) * GAP : H + 20 }}
      onPointerEnter={() => {
        window.clearTimeout(leaving.current);
        setOpen(true);
      }}
      onPointerLeave={() => {
        window.clearTimeout(leaving.current);
        leaving.current = window.setTimeout(() => {
          // Focus left by a mouse click must not keep the stack open; keyboard focus does.
          if (!region.current?.querySelector(":focus-visible")) setOpen(false);
        }, 120);
      }}
      onFocus={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) cameFrom.current = event.relatedTarget;
        setOpen(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      {list.map((toast) => (
        <ToastCard
          key={toast.id}
          toast={toast}
          depth={toast.gone ? 0 : live.length - 1 - live.indexOf(toast)}
          open={open}
          onDismiss={(how) => dismiss(toast.id, how)}
          onRemoved={() => setList((current) => current.filter((item) => item.id !== toast.id))}
        />
      ))}
    </section>
  );
}

function ToastCard({
  toast,
  depth,
  open,
  onDismiss,
  onRemoved,
}: {
  toast: Toast;
  depth: number;
  open: boolean;
  onDismiss: (how?: Partial<Toast>) => void;
  onRemoved: () => void;
}) {
  const card = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [undo, setUndo] = useState<"idle" | "busy" | "done">("idle");
  const left = useRef(LIFE);
  const counted = useRef(false);
  const place = useRef({ y: "0px", s: "1", o: "1", back: false, z: 20 });
  const drag = useRef({ on: false, x0: 0, dx: 0, trail: [] as [number, number][] });
  const calls = useRef({ onDismiss, onRemoved });
  calls.current = { onDismiss, onRemoved };
  const { gone } = toast;
  const undone = undo === "done";
  const paused = open || undo === "busy";

  // Collapsed, older toasts sit behind like a deck; expanded, they stand one above the other.
  // A leaving toast keeps its last place.
  if (!gone)
    place.current = {
      y: `${open ? -depth * (H + GAP) : -depth * 11}px`,
      s: (open ? 1 : 1 - depth * 0.055).toFixed(3),
      o: depth < MAX ? "1" : "0",
      back: !open && depth > 0,
      z: 20 - depth,
    };
  const { y, s, o, back, z } = place.current;

  useLayoutEffect(() => {
    const el = card.current;
    if (!el || reducedMotion()) return;
    const settled = place.current;
    el.style.transition = "none";
    el.style.setProperty("--y", "84px");
    el.style.setProperty("--s", ".9");
    el.style.setProperty("--o", "0");
    void el.offsetWidth;
    el.style.transition = "";
    el.style.setProperty("--y", settled.y);
    el.style.setProperty("--s", settled.s);
    el.style.setProperty("--o", settled.o);
  }, []);
  useEffect(() => {
    if (undone && !counted.current) {
      counted.current = true;
      left.current = 2000;
    }
    if (paused || gone) return;
    const start = Date.now();
    const timer = window.setTimeout(() => calls.current.onDismiss(), left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(500, left.current - (Date.now() - start));
    };
  }, [paused, gone, undone]);
  useLayoutEffect(() => {
    const el = card.current;
    if (!gone || !el) return;
    if (reducedMotion() || !el.animate) {
      calls.current.onRemoved();
      return;
    }
    let exit: Animation;
    if (toast.dir) {
      const distance = 380, speed = Math.max(1.2, Math.abs(toast.velocity ?? 0));
      el.classList.add("is-drag");
      exit = el.animate(
        [
          { transform: `translate3d(${drag.current.dx}px,${y},0) scale(${s})`, opacity: 1 },
          { transform: `translate3d(${toast.dir * distance}px,${y},0) scale(${s}) rotate(${toast.dir * 6}deg)`, opacity: 0 },
        ],
        { duration: Math.max(160, Math.min(320, distance / speed)), easing: "cubic-bezier(.2,.7,.3,1)", fill: "forwards" },
      );
    } else
      exit = el.animate(
        [
          { opacity: toast.quiet ? 0 : 1 },
          { transform: `translate3d(0,calc(${y} + 14px),0) scale(${Number(s) * 0.94})`, opacity: 0 },
        ],
        { duration: 260, easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards" },
      );
    exit.onfinish = () => calls.current.onRemoved();
  }, [gone]);

  const release = () => {
    const state = drag.current, el = card.current;
    if (!state.on || !el) return;
    state.on = false;
    const a = state.trail[0], b = state.trail.at(-1);
    const v = a && b && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0;
    el.style.opacity = "";
    if (Math.abs(state.dx) > 80 || Math.abs(v) > 0.6) {
      onDismiss({ dir: (Math.abs(v) > 0.6 ? v : state.dx) > 0 ? 1 : -1, velocity: v });
      return;
    }
    el.classList.remove("is-drag");
    el.style.setProperty("--x", "0px");
    state.dx = 0;
  };
  const runUndo = async () => {
    if (undo !== "idle" || !toast.undo) return;
    setUndo("busy");
    if (await toast.undo()) {
      if (card.current?.contains(document.activeElement)) close.current?.focus({ preventScroll: true });
      setUndo("done");
    } else calls.current.onDismiss();
  };
  return (
    <div
      ref={card}
      data-toast={toast.id}
      className={`u435-t is-in ${back ? "is-back" : ""} ${toast.failed ? "is-failed" : ""} ${undone ? "is-undo" : ""}`}
      // Only the newest toast is a live region: the ones behind it were already announced.
      role={gone || depth > 0 ? undefined : toast.failed ? "alert" : "status"}
      style={{ "--y": y, "--s": s, "--o": o, zIndex: z, pointerEvents: gone ? "none" : undefined } as CSSVariables}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || gone) return;
        event.preventDefault();
        event.stopPropagation();
        onDismiss();
      }}
      onPointerDown={(event) => {
        if (event.button !== 0 || (event.target as Element).closest("button") || gone) return;
        drag.current = { on: true, x0: event.clientX, dx: 0, trail: [[event.clientX, event.timeStamp]] };
        event.currentTarget.classList.add("is-drag");
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }}
      onPointerMove={(event) => {
        const state = drag.current;
        if (!state.on) return;
        state.dx = event.clientX - state.x0;
        state.trail.push([event.clientX, event.timeStamp]);
        if (state.trail.length > 5) state.trail.shift();
        event.currentTarget.style.setProperty("--x", state.dx.toFixed(1) + "px");
        event.currentTarget.style.opacity = String(Math.max(0.35, 1 - Math.abs(state.dx) / 320));
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <span className="u435-ic" aria-hidden="true">
        <span className="ok">
          <svg viewBox="0 0 24 24"><path d={toast.failed ? "M12 6v7.5M12 17.6v.1" : "m6 12.5 4 4 8-9"} /></svg>
        </span>
        <span className="bk">
          <svg viewBox="0 0 24 24"><path d="M9 14 4.5 9.5 9 5" /><path d="M4.5 9.5h9a5.5 5.5 0 0 1 0 11H11" /></svg>
        </span>
      </span>
      <span className="u435-tx">
        <b aria-hidden={undone || undefined}>{toast.text}</b>
        {toast.undo && <b aria-hidden={!undone || undefined}>Đã khôi phục</b>}
      </span>
      {toast.undo && (
        <button type="button" className="u435-un" aria-disabled={undo !== "idle" || undefined} onClick={runUndo}>
          Hoàn tác
        </button>
      )}
      <button ref={close} type="button" className="u435-x" aria-label="Ẩn tin này" onClick={() => onDismiss()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
      <span className="u435-pb" aria-hidden="true">
        <i
          key={String(undone)}
          style={{ animationDuration: `${undone ? 2000 : LIFE}ms`, animationPlayState: paused ? "paused" : "running" }}
        />
      </span>
    </div>
  );
}
