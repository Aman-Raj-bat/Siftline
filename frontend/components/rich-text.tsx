import type { ReactNode } from "react";

/** Inline code is the only formatting inside a paragraph. Everything is rendered as text, never as HTML. */
function inline(text: string): ReactNode {
  return text.split(/(`[^`\n]+`)/).map((part, i) =>
    i % 2 ? <code key={i} className="bg-secondary px-1 py-0.5 font-mono text-[0.88em] break-words">{part.slice(1, -1)}</code> : part,
  );
}

type Block =
  | { kind: "text" | "code" | "h3" | "h4"; text: string }
  | { kind: "ul" | "ol"; items: string[] };

/** Reads the light markup the backend keeps from articles: ## headings, - and 1. lists, ``` code. */
export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.split("\n");
  let open = false; // whether the next plain line continues the block above
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const last = blocks.at(-1);
    if (line.startsWith("```")) {
      const end = lines.indexOf("```", i + 1);
      if (end > i) {
        blocks.push({ kind: "code", text: lines.slice(i + 1, end).join("\n") });
        i = end;
        open = false;
        continue;
      }
    }
    if (!line.trim()) { open = false; continue; }
    const heading = /^(#{2,3}) (.+)$/.exec(line);
    const bullet = /^- (.+)$/.exec(line);
    const numbered = /^\d+\. (.+)$/.exec(line);
    if (heading) {
      blocks.push({ kind: heading[1].length === 2 ? "h3" : "h4", text: heading[2] });
      open = false;
    } else if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      const text = (bullet ?? numbered)![1];
      if (last?.kind === kind) (last as { items: string[] }).items.push(text);
      else blocks.push({ kind, items: [text] });
      open = true;
    } else if (open && last && "items" in last) last.items[last.items.length - 1] += `\n${line}`;
    else if (open && last?.kind === "text") last.text += `\n${line}`;
    else { blocks.push({ kind: "text", text: line }); open = true; }
  }
  return blocks;
}

export function RichText({ children }: { children: string }) {
  return (
    <div className="max-w-[68ch] space-y-4 text-[1.06rem] leading-[1.72] break-words text-soft">
      {parseBlocks(children).map((block, i) => {
        switch (block.kind) {
          case "h3": return <h3 key={i} className="display pt-3 text-[1.3rem] leading-tight text-foreground">{inline(block.text)}</h3>;
          case "h4": return <h4 key={i} className="pt-2 leading-snug font-bold text-foreground">{inline(block.text)}</h4>;
          case "code": return <pre key={i} tabIndex={0} className="scroll-slim overflow-x-auto bg-sidebar p-4 font-mono text-[0.85rem] leading-relaxed">{block.text}</pre>;
          case "ul":
          case "ol": {
            const List = block.kind;
            return (
              <List key={i} className={`space-y-1.5 pl-6 marker:text-muted-foreground ${List === "ul" ? "list-[square]" : "list-decimal"}`}>
                {block.items.map((item, n) => <li key={n} className="pl-1 whitespace-pre-line">{inline(item)}</li>)}
              </List>
            );
          }
          default: return <p key={i} className="whitespace-pre-line">{inline(block.text)}</p>;
        }
      })}
    </div>
  );
}
