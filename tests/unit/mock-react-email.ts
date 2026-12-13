import type { ReactElement } from "react";

/** Stand-in for @react-email/components in the sender tests: `render` returns a fixed HTML document. */
export function render(element: ReactElement): Promise<string> {
  return Promise.resolve(`<html><body data-type="${typeof element.type === "string" ? element.type : "component"}"></body></html>`);
}
