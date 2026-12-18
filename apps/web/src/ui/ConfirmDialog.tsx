// Lucian UX/UI Prompt #436 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#436
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import { reducedMotion } from "./motion";
import "./confirm-dialog.css";

export interface ConfirmOptions {
  title: string;
  /** Each line becomes a line of the description. */
  body?: string;
  confirmLabel: string;
  /** Deletes get the bin animation and the red button. */
  danger?: boolean;
}
type Phase = "pre" | "open" | "del" | "gone";
interface Request extends ConfirmOptions {
  id: number;
  resolve: (accepted: boolean) => void;
  opener: Element | null;
}

let show: ((request: Request) => void) | null = null;
let count = 0;

/** In-page replacement for window.confirm. Resolves false when the user cancels. */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  const open = show;
  if (!open)
    return Promise.resolve(window.confirm([options.title, options.body].filter(Boolean).join("\n")));
  return new Promise((resolve) =>
    open({ ...options, id: count++, resolve, opener: document.activeElement }),
  );
}

/** Mount once. Draws the dialog that confirmDialog() asks for. */
export function ConfirmHost() {
  const [request, setRequest] = useState<Request | null>(null);
  const current = useRef<Request | null>(null);
  useEffect(() => {
    const open = (next: Request) => {
      current.current?.resolve(false);
      current.current = next;
      setRequest(next);
    };
    show = open;
    return () => {
      if (show === open) show = null;
      current.current?.resolve(false);
      current.current = null;
    };
  }, []);
  if (!request) return null;
  return (
    <ConfirmDialog
      key={request.id}
      request={request}
      onClosed={() => {
        current.current = null;
        setRequest(null);
      }}
    />
  );
}

function ConfirmDialog({ request, onClosed }: { request: Request; onClosed: () => void }) {
  const id = useId();
  const [phase, setPhase] = useState<Phase>("pre");
  const busy = useRef(false);
  const card = useRef<HTMLDivElement>(null);
  const no = useRef<HTMLButtonElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  const timers = useRef<number[]>([]);
  const closed = useRef(onClosed);
  closed.current = onClosed;

  const leave = () => {
    const { opener } = request;
    if (card.current?.contains(document.activeElement) && opener instanceof HTMLElement && opener.isConnected)
      opener.focus({ preventScroll: true });
    setPhase("gone");
    timers.current.push(window.setTimeout(() => closed.current(), reducedMotion() ? 0 : 320));
  };
  const settle = (accepted: boolean) => {
    if (busy.current) return;
    busy.current = true;
    request.resolve(accepted);
    if (!accepted || !request.danger) return leave();
    setPhase("del");
    timers.current.push(window.setTimeout(leave, reducedMotion() ? 200 : 1350));
  };
  const act = useRef(settle);
  act.current = settle;

  useLayoutEffect(() => {
    void card.current?.offsetWidth;
    setPhase("open");
    no.current?.focus({ preventScroll: true });
  }, []);
  const gone = phase === "gone";
  useEffect(() => {
    if (gone) return;
    // Captured on window so an editor dialog underneath never sees Escape or Tab.
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Tab") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === "Escape") act.current(false);
      else (document.activeElement === no.current ? ok : no).current?.focus({ preventScroll: true });
    };
    const back = () => act.current(false);
    window.addEventListener("keydown", key, true);
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("popstate", back);
    };
  }, [gone]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const locked = phase === "del" || gone || undefined;
  return (
    <div className={`u436 is-${phase} ${request.danger ? "" : "u436-plain"}`}>
      <div
        ref={card}
        className="u436-d"
        role="alertdialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={id + "t"}
        aria-describedby={request.body ? id + "p" : undefined}
      >
        <div className="u436-ic" aria-hidden="true">
          {request.danger ? <Bin clip={id + "c"} /> : <Icon name="check" size={28} />}
        </div>
        <h3 id={id + "t"}>{request.title}</h3>
        {request.body && <p id={id + "p"}>{request.body}</p>}
        <div className="u436-bs">
          <button ref={no} type="button" className="u436-no" aria-disabled={locked} onClick={() => settle(false)}>
            Hủy
          </button>
          <button ref={ok} type="button" className="u436-ok" aria-disabled={locked} onClick={() => settle(true)}>
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function Bin({ clip }: { clip: string }) {
  return (
    <svg viewBox="0 0 32 32">
      <defs>
        <clipPath id={clip}>
          <rect x="-10" y="-30" width="52" height="40.5" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <g className="doc">
          <path d="M12.5 -1.5h5l3 3v8h-8z" />
          <path d="M14.5 3.5h3.5M14.5 6h3.5" strokeWidth="1.2" />
        </g>
      </g>
      <g className="lid">
        <path d="M5.5 9.5h21" />
        <path d="M12.5 9V7a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 19.5 7v2" />
      </g>
      <g className="bd">
        <path d="M8 10.5l1.3 14.6a2.4 2.4 0 0 0 2.4 2.2h8.6a2.4 2.4 0 0 0 2.4-2.2L24 10.5" />
        <path d="M13.5 15v7.5M18.5 15v7.5" />
      </g>
    </svg>
  );
}
