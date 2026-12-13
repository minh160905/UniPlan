// Lucian UX/UI Prompt #093 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#093
import { reducedMotion } from "./motion";
import "./celebrate.css";

const COLORS = ["#22C3A6", "#10B981", "#FFB547", "#FF6B8B", "#7B61FF", "#3D8BFF"];
const colorAt = (index: number) => COLORS[index % COLORS.length] ?? "#22C3A6";

/** Eight dots jump out around a box that was just ticked. */
export function popDots(box: Element) {
  if (reducedMotion() || !box.animate) return;
  const rect = box.getBoundingClientRect();
  for (let i = 0; i < 8; i++) {
    const dot = document.createElement("span");
    const angle = (i / 8) * Math.PI * 2 + 0.3, distance = 20 + Math.random() * 8;
    dot.className = "u093-p";
    dot.setAttribute("aria-hidden", "true");
    dot.style.left = rect.left + rect.width / 2 + "px";
    dot.style.top = rect.top + rect.height / 2 + "px";
    dot.style.background = colorAt(i);
    document.body.append(dot);
    dot.animate(
      [
        { transform: "translate(0,0) scale(1)", opacity: 1 },
        { transform: `translate(${Math.cos(angle) * distance}px,${Math.sin(angle) * distance}px) scale(0)`, opacity: 1 },
      ],
      { duration: 520, easing: "cubic-bezier(.2,.7,.3,1)" },
    ).onfinish = () => dot.remove();
  }
}

/** Paper bursts up in a fan inside the given card, then falls and is cleared away. */
export function confetti(card: Element) {
  if (reducedMotion() || !card.animate) return;
  const { left, top, width: W, height: H } = card.getBoundingClientRect();
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d");
  if (!c || !W || !H) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.className = "u093-cf";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  Object.assign(canvas.style, { left: left + "px", top: top + "px", width: W + "px", height: H + "px" });
  document.body.append(canvas);
  const pieces = Array.from({ length: 90 }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9, speed = 380 + Math.random() * 420;
    return {
      x: W / 2 + (Math.random() - 0.5) * 40, y: Math.max(180, H * 0.45),
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      r: Math.random() * 6, vr: (Math.random() - 0.5) * 14,
      w: 5 + Math.random() * 5, h: 8 + Math.random() * 6,
      color: colorAt(i), t: 0, life: 1.6 + Math.random() * 0.9,
    };
  });
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.033, Math.max(0, now - last) / 1000);
    let alive = 0;
    last = now;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    for (const p of pieces) {
      p.t += dt;
      if (p.t > p.life || p.y > H + 20) continue;
      alive++;
      p.vy += 900 * dt; p.vx *= 0.985; p.vy *= 0.985;
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.r);
      c.globalAlpha = Math.max(0, Math.min(1, (p.life - p.t) / 0.4));
      c.scale(1, Math.cos(p.t * 9 + p.w));
      c.fillStyle = p.color;
      c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      c.restore();
    }
    if (alive && card.isConnected) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}
