/**
 * Renders one JSON-LD script. Server Component: no client JavaScript.
 * `<` and the two JS line separators are escaped so the data can never close
 * the script tag or break a parser.
 */
const UNSAFE = /[<\u2028\u2029]/g;

export function JsonLd({ data }: { data: object | null }) {
  if (!data) return null;
  const json = JSON.stringify(data).replace(UNSAFE, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
