// The Markdown report as HTML, for the page of `rgesn-audit ouvrir`.
// shortcut: this turns into HTML only what renderReport writes (headings of levels 1 to 4, paragraphs, bullets with one level of sub-bullets,
// quotes holding paragraphs and bullets, the table of measures, fenced code, code spans, bold); it is no general Markdown converter. When another
// consumer needs a second format of the report, build the report in src/report/ as a tree with two writers, Markdown and HTML.

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

const HEADING = /^(#{1,4}) (.*)$/;
const BULLET = /^- (.*)$/;
const SUB_BULLET = /^ {2}- (.*)$/;
const QUOTE = /^&gt;(?: (.*))?$/; // the text is escaped before it is read: ">" is "&gt;" by then
const FENCE = "```";
// A code span as CommonMark reads it: a run of backticks, closed by the next run of the same length.
const CODE_SPAN = /(?<!`)(`+)(?!`)([^]*?)(?<!`)\1(?!`)/;

const startsBlock = (line: string): boolean => HEADING.test(line) || BULLET.test(line) || QUOTE.test(line) || line.startsWith("|") || line.startsWith(FENCE);

// codeSpan pads the text with a space on each side when it starts or ends with a backtick.
const unpad = (code: string): string => (code.startsWith(" ") && code.endsWith(" ") && code.trim() !== "" ? code.slice(1, -1) : code);

/** Code spans, then bold outside them. split gives the text, then the fence and the code of each span. */
function inline(text: string): string {
  return text.split(CODE_SPAN).map((part, index) => {
    if (index % 3 === 1) return "";
    return index % 3 === 2 ? `<code>${unpad(part)}</code>` : part.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  }).join("");
}

function list(items: readonly string[]): string {
  let html = "<ul>";
  let nested = false;
  for (const [index, item] of items.entries()) {
    const sub = SUB_BULLET.exec(item);
    if (sub !== null) {
      html += `${nested ? "" : "<ul>"}<li>${inline(sub[1] ?? "")}</li>`;
      nested = true;
    } else {
      html += `${nested ? "</ul>" : ""}${index > 0 ? "</li>" : ""}<li>${inline(BULLET.exec(item)?.[1] ?? item)}`;
      nested = false;
    }
  }
  return `${html}${nested ? "</ul>" : ""}</li></ul>`;
}

const cells = (row: string, tag: "th" | "td"): string => `<tr>${row.replace(/^\||\|$/g, "").split("|").map((cell) => `<${tag}>${inline(cell.trim())}</${tag}>`).join("")}</tr>`;

/** Each block of the lines, followed by a line break. */
function blocks(lines: readonly string[]): string {
  let html = "";
  let next = 0;
  const take = (accept: (line: string) => boolean): string[] => {
    const taken: string[] = [];
    while (next < lines.length && accept(lines[next] ?? "")) taken.push(lines[next++] ?? "");
    return taken;
  };
  while (next < lines.length) {
    const line = lines[next] ?? "";
    const heading = HEADING.exec(line);
    if (line === "") next++;
    else if (heading !== null) {
      const level = (heading[1] ?? "").length + 1; // the page has its own h1
      html += `<h${level}>${inline(heading[2] ?? "")}</h${level}>\n`;
      next++;
    } else if (line.startsWith(FENCE)) {
      next++;
      const code = take((candidate) => candidate !== FENCE);
      next++;
      html += `<pre><code>${code.join("\n")}</code></pre>\n`;
    } else if (line.startsWith("|")) {
      const [head = "", , ...rows] = take((candidate) => candidate.startsWith("|")); // the second row is the separator
      html += `<table><thead>${cells(head, "th")}</thead><tbody>${rows.map((row) => cells(row, "td")).join("")}</tbody></table>\n`;
    } else if (QUOTE.test(line)) {
      html += `<blockquote>${blocks(take((candidate) => QUOTE.test(candidate)).map((quoted) => QUOTE.exec(quoted)?.[1] ?? ""))}</blockquote>\n`;
    } else if (BULLET.test(line)) {
      html += `${list(take((candidate) => BULLET.test(candidate) || SUB_BULLET.test(candidate)))}\n`;
    } else {
      next++;
      html += `<p>${inline([line, ...take((candidate) => candidate !== "" && !startsBlock(candidate))].join("\n"))}</p>\n`;
    }
  }
  return html;
}

/** Every character of the text is escaped first: only the tags made here, without attributes, are tags. Headings start at h2. */
export function reportHtml(markdown: string): string {
  return blocks(markdown.replace(/[&<>"']/g, (character) => ESCAPES[character] ?? character).split("\n"));
}
