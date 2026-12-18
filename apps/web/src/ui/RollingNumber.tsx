// Lucian UX/UI Prompt #426 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#426
import { useEffect, useRef, useState } from "react";
import type { CSSVariables } from "../ui-types";
import { reducedMotion } from "./motion";
import "./rolling-number.css";

const STRIP = Array.from({ length: 20 }, (_, index) => index % 10);

/** Digits roll up from 0 when they come into view. Screen readers get the plain value. */
export function RollingNumber({ value }: { value: string | number }) {
  const root = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);
  const rolled = useRef(0);
  const text = String(value);
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      setShown(true);
      observer.disconnect();
    }, { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const again = () => {
    if (!shown || reducedMotion() || Date.now() - rolled.current < 900) return;
    rolled.current = Date.now();
    const columns = [...(root.current?.querySelectorAll<HTMLElement>("[data-d]") ?? [])];
    for (const column of columns) {
      column.style.transition = "none";
      column.style.setProperty("--d", column.dataset.d ?? "0");
    }
    void root.current?.offsetWidth;
    for (const column of columns) {
      column.style.transition = "";
      column.style.setProperty("--d", String(Number(column.dataset.d) + 10));
    }
  };
  let order = 0;
  return (
    <span className="u426" ref={root} onPointerEnter={again}>
      <span className="u426-sr">{text}</span>
      <span className="u426-n" aria-hidden="true">
        {(text.match(/\d|\D+/g) ?? []).map((part, index) =>
          /\d/.test(part) ? (
            <span className="u426-col" key={index}>
              <span
                data-d={part}
                style={{ "--k": order++, "--d": shown ? Number(part) + 10 : 0 } as CSSVariables}
              >
                {STRIP.map((digit, row) => <b key={row}>{digit}</b>)}
              </span>
            </span>
          ) : (
            <i key={index}>{part}</i>
          ),
        )}
      </span>
    </span>
  );
}
