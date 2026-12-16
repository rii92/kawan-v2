import { Fragment, type ReactNode } from 'react';
import { MarkdownTableView } from './MarkdownTableView';

export type MarkdownBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; raw: string }
  | { type: 'hr' };

/**
 * Parser Markdown ringan dan aman (tanpa innerHTML) untuk jawaban statistik BPS.
 * Mendukung paragraf, heading, daftar berpoin/bernomor, tabel Markdown, bold, italic, dan inline code.
 */
export function parseMarkdownBlocks(content: string): MarkdownBlock[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  const isTableSeparator = (line: string) =>
    /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(line.trim());

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Heading (# .. ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Markdown pipe table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const tableLines: string[] = [lines[i], lines[i + 1]];
      i += 2;
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        tableLines.push(lines[i]);
        i++;
      }
      blocks.push({ type: 'table', raw: tableLines.join('\n') });
      continue;
    }

    // Unordered list (- or *)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, '').trim());
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, '').trim());
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (kumpulkan baris berurutan hingga baris kosong atau blok baru)
    const paraLines: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const nextTrimmed = lines[i].trim();
      if (
        !nextTrimmed ||
        /^(-{3,}|\*{3,})$/.test(nextTrimmed) ||
        /^#{1,3}\s+/.test(nextTrimmed) ||
        /^[-*•]\s+/.test(nextTrimmed) ||
        /^\d+[.)]\s+/.test(nextTrimmed) ||
        (nextTrimmed.includes('|') &&
          i + 1 < lines.length &&
          isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(nextTrimmed);
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

export function normalizeInlineLatexUnits(text: string): string {
  return text
    .replace(/\$\s*\\text\{([^}]+)\}\s*\^\{?2\}?\s*\$/g, '$1²')
    .replace(/\$\s*\\text\{([^}]+)\}\s*\^\{?3\}?\s*\$/g, '$1³')
    .replace(/\$\s*([a-zA-Z]+)\s*\^\{?2\}?\s*\$/g, '$1²')
    .replace(/\$\s*([a-zA-Z]+)\s*\^\{?3\}?\s*\$/g, '$1³')
    .replace(/\$\s*\\text\{([^}]+)\}\s*\$/g, '$1')
    .replace(/\\text\{([^}]+)\}\^2/g, '$1²')
    .replace(/\\text\{([^}]+)\}\^3/g, '$1³')
    .replace(/\bkm\^2\b/gi, 'km²')
    .replace(/\bm\^2\b/gi, 'm²');
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const cleaned = normalizeInlineLatexUnits(text);
  // Tokenize **bold**, `code`, and *italic* safely
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  const parts = cleaned.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 text-[12px] font-mono bg-slate-100 text-slate-800 rounded"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-slate-700">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function renderMultilineInline(text: string): ReactNode {
  const lines = text.split('\n');
  return lines.map((line, idx) => (
    <Fragment key={idx}>
      {idx > 0 && <br />}
      {renderInlineMarkdown(line)}
    </Fragment>
  ));
}

interface RichAnswerViewProps {
  content: string;
  isStreaming?: boolean;
}

export function RichAnswerView({ content, isStreaming = false }: RichAnswerViewProps) {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="space-y-3 text-sm text-slate-800 leading-relaxed break-words">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading':
            return (
              <h4
                key={idx}
                className={`${
                  block.level === 1
                    ? 'text-base'
                    : block.level === 2
                      ? 'text-[15px]'
                      : 'text-sm'
                } font-semibold text-slate-900 pt-1`}
              >
                {renderInlineMarkdown(block.text)}
              </h4>
            );
          case 'paragraph':
            return (
              <p key={idx} className="leading-relaxed">
                {renderMultilineInline(block.text)}
              </p>
            );
          case 'ul':
            return (
              <ul key={idx} className="list-disc pl-5 space-y-1.5 marker:text-slate-400">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="leading-relaxed">
                    {renderInlineMarkdown(item)}
                  </li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={idx} className="list-decimal pl-5 space-y-1.5 marker:text-slate-500 marker:font-mono marker:text-xs">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx} className="leading-relaxed">
                    {renderInlineMarkdown(item)}
                  </li>
                ))}
              </ol>
            );
          case 'table':
            return <MarkdownTableView key={idx} markdown={block.raw} compact />;
          case 'hr':
            return <hr key={idx} className="border-slate-200 my-2" />;
        }
      })}
      {isStreaming && (
        <span
          aria-hidden="true"
          className="inline-block w-1.5 h-4 align-middle bg-teal-700 animate-pulse ml-0.5"
        />
      )}
    </div>
  );
}
