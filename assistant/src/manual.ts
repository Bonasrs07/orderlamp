export interface Section { heading: string; content: string }

/** One section of the manual is one searchable piece: short, and with a title a person can check. */
export function splitManual(markdown: string): Section[] {
  return markdown.split(/^## /m).slice(1).map((part) => {
    const [heading = '', ...rest] = part.split('\n');
    return { heading: heading.trim(), content: rest.join('\n').trim() };
  });
}
