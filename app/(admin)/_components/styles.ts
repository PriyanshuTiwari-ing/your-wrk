/** Class strings shared by the admin forms (the design tokens of app/globals.css, no site components). */
export const field =
  "min-h-11 w-full rounded-control border border-strong bg-canvas px-4 py-2.5 text-body text-ink transition-colors duration-[160ms] ease-editorial hover:border-ink";
export const label = "tabular-meta text-meta text-muted";
export const primaryButton =
  "inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-control bg-accent px-5 text-ui text-accent-ink transition-colors duration-[160ms] ease-editorial hover:bg-accent-hover active:scale-[0.97] disabled:cursor-progress disabled:opacity-70";
export const secondaryButton =
  "inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-control border border-strong px-5 text-ui text-ink transition-colors duration-[160ms] ease-editorial hover:border-ink active:scale-[0.97] disabled:cursor-progress disabled:opacity-70";

/** A text field of a form, or "" when it is missing or is a file. */
export function formText(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value : "";
}
