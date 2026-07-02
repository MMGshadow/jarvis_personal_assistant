"use client";

import React from "react";

// Minimal, dependency-free markdown renderer sufficient for chat output:
// fenced code blocks, inline code, bold, bullet lists, links, and paragraphs.
function renderInline(text: string, keyBase: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Split on inline code first.
  const parts = text.split(/(`[^`]+`)/g);
  parts.forEach((part, i) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      nodes.push(<code key={`${keyBase}-c${i}`}>{part.slice(1, -1)}</code>);
      return;
    }
    // bold
    const boldSplit = part.split(/(\*\*[^*]+\*\*)/g);
    boldSplit.forEach((seg, j) => {
      if (seg.startsWith("**") && seg.endsWith("**")) {
        nodes.push(<strong key={`${keyBase}-b${i}-${j}`}>{seg.slice(2, -2)}</strong>);
        return;
      }
      // links [text](url)
      const linkRe = /\[([^\]]+)\]\(([^)]+)\)/g;
      let last = 0;
      let m: RegExpExecArray | null;
      let idx = 0;
      while ((m = linkRe.exec(seg))) {
        if (m.index > last) nodes.push(seg.slice(last, m.index));
        nodes.push(
          <a key={`${keyBase}-l${i}-${j}-${idx++}`} href={m[2]} target="_blank" rel="noreferrer">
            {m[1]}
          </a>
        );
        last = m.index + m[0].length;
      }
      if (last < seg.length) nodes.push(seg.slice(last));
    });
  });
  return nodes;
}

export default function Markdown({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = text.split("\n");
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    // fenced code block
    if (line.trim().startsWith("```")) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        code.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      blocks.push(
        <pre key={`k${key++}`}>
          <code>{code.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // bullet list
    if (/^\s*[-•*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-•*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-•*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`k${key++}`}>
          {items.map((it, idx) => (
            <li key={idx}>{renderInline(it, `k${key}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // blank line
    if (line.trim() === "") {
      i++;
      continue;
    }

    // paragraph (collect consecutive non-empty, non-special lines)
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !/^\s*[-•*]\s+/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`k${key++}`}>{renderInline(para.join(" "), `k${key}`)}</p>
    );
  }

  return <div className="md text-sm leading-relaxed">{blocks}</div>;
}
