/** One element of the project's page, as the picker in Preview describes it when the person clicks it. */
export interface Picked {
  /** The page's path and query, as the dev server serves it. */
  page: string;
  tag: string;
  /** A selector that finds the element again. */
  selector: string;
  text: string;
  /** Its markup, cut at 2,000 characters. */
  html: string;
  /** The computed styles that say most about how it looks. */
  styles: Record<string, string>;
  size: { width: number; height: number };
  /** The React component that drew it, and where it's written when React says so. */
  component: { name: string; file: string | null } | null;
}

const isText = (v: unknown): v is string => typeof v === "string";

/** Whether a message from the previewed page is a picked element, checked field by field since the page is the project's own code. */
export function isPicked(data: unknown): data is Picked & { shoji: "picked" } {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  const size = d.size as Record<string, unknown> | undefined;
  const component = d.component as Record<string, unknown> | null | undefined;
  return (
    d.shoji === "picked" &&
    isText(d.page) &&
    isText(d.tag) &&
    isText(d.selector) &&
    isText(d.text) &&
    isText(d.html) &&
    !!d.styles &&
    typeof d.styles === "object" &&
    Object.values(d.styles).every(isText) &&
    !!size &&
    typeof size.width === "number" &&
    typeof size.height === "number" &&
    (component === null ||
      (!!component && isText(component.name) && (component.file === null || isText(component.file))))
  );
}

/** What the element is called in Preview's bar: its tag, with the component that drew it, or else its words. */
export function pickedName(p: Picked): string {
  if (p.component) return `${p.tag} in ${p.component.name}`;
  const words = p.text.split("\n")[0].trim();
  if (!words) return p.tag;
  return `${p.tag} “${words.length > 24 ? `${words.slice(0, 24)}…` : words}”`;
}

/** The person's words about one element, with what Build needs to find it and see how it looks now. */
export function pickNote(p: Picked, note: string): string {
  const lines = [`On the page ${p.page}, change this element: ${note.trim()}`, "", `- Element: \`${p.selector}\``];
  if (p.component) {
    lines.push(`- Drawn by: ${p.component.name}${p.component.file ? ` (${p.component.file})` : ""}`);
  }
  if (p.text) lines.push(`- Its text: "${p.text.length > 120 ? `${p.text.slice(0, 120)}…` : p.text}"`);
  lines.push(`- Size on screen: ${p.size.width} × ${p.size.height} px`);
  const styles = Object.entries(p.styles);
  if (styles.length) lines.push(`- Styles now: ${styles.map(([k, v]) => `${k}: ${v}`).join("; ")}`);
  lines.push("", "Its markup now:", "```html", p.html, "```");
  return lines.join("\n");
}
