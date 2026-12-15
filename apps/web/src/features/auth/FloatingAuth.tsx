// Lucian UX/UI Prompt #403 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#403
import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import "./floating-auth.css";

export const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Floating-label field. `shake` changes value each time the field should shake again. */
export function FloatField({
  label,
  field,
  value,
  error,
  shake,
  password,
  type = "text",
  reserveMessage,
  ...input
}: {
  label: string;
  field: UseFormRegisterReturn;
  value: string;
  error?: string;
  shake?: number;
  password?: boolean;
  type?: string;
  reserveMessage?: boolean;
  autoComplete?: string;
  required?: boolean;
  maxLength?: number;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!shake || !el) return;
    el.classList.remove("is-shake");
    void el.offsetWidth;
    el.classList.add("is-shake");
    el.querySelector("input")?.focus({ preventScroll: true });
  }, [shake]);
  const cls = [
    "u403-f",
    password && "u403-pw",
    focused && "is-f",
    (focused || value) && "is-up",
    error && "is-err",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      <div ref={box} className={cls} onAnimationEnd={(e) => e.currentTarget.classList.remove("is-shake")}>
        <input
          {...input}
          {...field}
          id={id}
          className="u403-in"
          type={password ? (visible ? "text" : "password") : type}
          spellCheck={false}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? id + "m" : undefined}
          onFocus={() => setFocused(true)}
          onBlur={(event) => {
            setFocused(false);
            return field.onBlur(event);
          }}
        />
        <label htmlFor={id}>{label}</label>
        {password && (
          <button
            type="button"
            className="u403-eye"
            aria-label="Hiện ký tự đã nhập"
            aria-pressed={visible}
            onClick={() => setVisible(!visible)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <g className="lid">
                <path d="M2 10s3-5.2 8-5.2S18 10 18 10s-3 5.2-8 5.2S2 10 2 10z" />
                <circle cx="10" cy="10" r="2.4" />
              </g>
              <g className="lash">
                <path d="M3 10.4c2 2.4 4.4 3.4 7 3.4s5-1 7-3.4M6 13l-1 1.6M10 14v1.8M14 13l1 1.6" />
              </g>
            </svg>
          </button>
        )}
      </div>
      {(error || reserveMessage) && (
        <p id={id + "m"} className={"u403-msg" + (error ? " is-on" : "")} role={error ? "alert" : undefined}>
          {error}
        </p>
      )}
    </>
  );
}

export function SubmitMorph({
  state,
  disabled,
  children,
}: {
  state: "idle" | "busy" | "ok";
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <button
        type="submit"
        className={"u403-go" + (state === "busy" ? " is-busy" : state === "ok" ? " is-ok" : "")}
        disabled={disabled || state !== "idle"}
        aria-busy={state === "busy" || undefined}
      >
        <span>{children}</span>
        <i aria-hidden="true" />
        <svg viewBox="0 0 22 22" aria-hidden="true">
          <path d="M5.5 11.5l4 4L17 7.5" />
        </svg>
      </button>
      <p className="u403-live" role="status">
        {state === "busy" ? "Đang kiểm tra" : state === "ok" ? "Đã đăng nhập" : ""}
      </p>
    </>
  );
}
