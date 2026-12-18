// Lucian UX/UI Prompt #417 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#417
import { useEffect, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { BrandLogo, Icon } from "../icons";
import "./app-sidebar.css";

export type SidebarItem = readonly [key: string, label: string, icon: string];

export function AppSidebar({
  items,
  active,
  onPick,
  rail,
  onRail,
  open,
  onClose,
  footer,
  onSignOut,
  signingOut,
}: {
  items: readonly SidebarItem[];
  active: string;
  onPick: (key: string) => void;
  rail: boolean;
  onRail: (rail: boolean) => void;
  open: boolean;
  onClose: () => void;
  footer?: ReactNode;
  onSignOut: () => void;
  signingOut: boolean;
}) {
  const nav = useRef<HTMLUListElement>(null);
  const pill = useRef<HTMLLIElement>(null);
  const first = useRef(true);
  const place = () => {
    const list = nav.current, mark = pill.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]')?.parentElement;
    if (!list || !mark) return;
    mark.hidden = !current;
    if (current) mark.style.setProperty("--py", current.offsetTop + "px");
  };
  useLayoutEffect(() => {
    const mark = pill.current;
    if (!mark) return;
    if (first.current) {
      mark.style.transition = "none";
      place();
      void mark.offsetWidth;
      mark.style.transition = "";
      first.current = false;
    } else place();
  }, [active]);
  useEffect(() => {
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, []);
  const arrows = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const to = event.key === "ArrowDown" ? index + 1 : event.key === "ArrowUp" ? index - 1 : null;
    const buttons = nav.current?.querySelectorAll<HTMLButtonElement>(".u417-it");
    if (to === null || !buttons?.[to]) return;
    event.preventDefault();
    buttons[to].focus();
  };
  return (
    <aside id="app-sidebar" className={`sidebar u417-sb${rail ? " is-rail" : ""}${open ? " open" : ""}`} aria-label="Thanh điều hướng">
      <div className="u417-hd">
        <BrandLogo className="brand-mark" size={30} />
        <b className="u417-lb">UniPlan</b>
        <button className="icon-btn side-close" onClick={onClose} aria-label="Đóng menu">
          <Icon name="x" />
        </button>
      </div>
      <ul className="u417-nav" ref={nav}>
        <li className="u417-pl" aria-hidden="true" ref={pill} />
        {items.map(([key, label, icon], index) => (
          <li key={key}>
            <button
              type="button"
              className="u417-it"
              title={label}
              aria-current={active === key ? "page" : undefined}
              onClick={() => onPick(key)}
              onKeyDown={(event) => arrows(event, index)}
            >
              <Icon name={icon} size={18} />
              <span className="u417-lb">{label}</span>
            </button>
          </li>
        ))}
      </ul>
      {footer && <div className="u417-foot">{footer}</div>}
      <div className="u417-out">
        <button type="button" className="u417-it" onClick={onSignOut} disabled={signingOut} title="Đăng xuất">
          <Icon name="logout" size={18} />
          <span className="u417-lb">Đăng xuất</span>
        </button>
      </div>
      <button
        className="u417-tg"
        type="button"
        aria-controls="app-sidebar"
        aria-expanded={!rail}
        aria-label={rail ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
        onClick={() => onRail(!rail)}
      >
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path d="M7.5 2.5 4 6l3.5 3.5" />
        </svg>
      </button>
    </aside>
  );
}
