// Lucian UX/UI Prompt #439 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#439
import { useRef } from "react";
import type { ReactNode } from "react";
import "./skeleton.css";

export type SkeletonShape = "overview" | "list" | "calendar" | "detail";

/** Grey bones in the shape of what is coming. The text is kept for screen readers. */
export function Skeleton({ shape = "list" }: { shape?: SkeletonShape }) {
  return (
    <div className={`u439 u439-${shape}`} aria-busy="true">
      <p className="u439-live" aria-live="polite">Đang tải…</p>
      <div className="u439-sk" aria-hidden="true">
        {shape === "overview" && (
          <>
            <div className="u439-c u439-cells">
              {[0, 1, 2, 3].map((cell) => <div key={cell}><i className="n" /><i className="a" /></div>)}
            </div>
            <div className="u439-two">
              <div className="u439-c"><i className="t" /><i className="u439-im" /></div>
              <div className="u439-c"><i className="t" /><Rows count={4} /></div>
            </div>
          </>
        )}
        {shape === "list" && <div className="u439-c"><i className="t" /><Rows count={6} /></div>}
        {shape === "calendar" && (
          <div className="u439-c u439-grid">{Array.from({ length: 28 }, (_, day) => <i key={day} />)}</div>
        )}
        {shape === "detail" && (
          <>
            <i className="t" />
            <div className="u439-facts"><i /><i /><i /></div>
            <div><Rows count={3} /></div>
          </>
        )}
      </div>
    </div>
  );
}
function Rows({ count }: { count: number }) {
  return Array.from({ length: count }, (_, row) => (
    <div className="u439-row" key={row}>
      <i className="dot" />
      <span><i className="b" /><i className="c" /></span>
    </div>
  ));
}

/** Remembers whether this screen ever showed its skeleton, so cached pages open without an entrance. */
export function useWaited(loading: boolean) {
  const waited = useRef(loading);
  if (loading) waited.current = true;
  return waited.current;
}
/** Fades its children in one after another. It has no box of its own, so the layout is unchanged. */
export function Reveal({ on, children }: { on: boolean; children: ReactNode }) {
  const entering = useRef(on);
  return <div className={entering.current ? "u439-real" : "u439-plain"}>{children}</div>;
}
