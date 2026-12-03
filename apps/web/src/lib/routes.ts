// Preserve links shared before M4 while using normal BrowserRouter URLs afterwards.
export function legacyDestination(hash: string): string | null {
  if (!hash.startsWith("#/")) return null;
  const path = hash.slice(1);
  return /^\/(?!\/)/.test(path) && !/[\\\u0000-\u001f\u007f]/.test(path)
    ? path
    : "/";
}
export function safeReturnPath(value: unknown) {
  return typeof value === "string" &&
    /^\/(?!\/)/.test(value) &&
    !/^\/(?:login|register)(?:[/?#]|$)/.test(value) &&
    !/[\\\u0000-\u001f\u007f]/.test(value)
    ? value
    : "/dashboard";
}
