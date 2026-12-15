/** Read at the moment an effect starts, so a change of the system setting applies at once. */
export const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
