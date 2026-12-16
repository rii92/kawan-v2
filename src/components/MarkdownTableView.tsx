interface MarkdownTableViewProps {
  markdown: string;
  compact?: boolean;
}

interface ParsedTable {
  headers: string[];
  rows: string[][];
}

function parseMarkdownTable(markdown: string): ParsedTable | null {
  const lines = markdown
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|'));

  if (lines.length < 2) return null;

  const splitRow = (row: string) =>
    row
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());

  const headers = splitRow(lines[0]);
  const isSeparator = (line: string) => /^\|?[\s:|-]+\|?$/.test(line);
  const startRowIdx = isSeparator(lines[1]) ? 2 : 1;
  const rows = lines.slice(startRowIdx).map(splitRow);

  return { headers, rows };
}

function looksNumeric(value: string): boolean {
  const cleaned = value.trim();
  if (!cleaned || cleaned === '...' || cleaned === '-' || cleaned === '–') return true;
  return /^[\d.,%+-]+$/.test(cleaned);
}

export function MarkdownTableView({ markdown, compact = false }: MarkdownTableViewProps) {
  const parsed = parseMarkdownTable(markdown);

  if (!parsed) {
    return (
      <pre className="whitespace-pre-wrap font-mono text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3 overflow-x-auto">
        {markdown}
      </pre>
    );
  }

  return (
    <div className="overflow-x-auto border border-slate-200 rounded-md bg-white">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50">
            {parsed.headers.map((header, idx) => (
              <th
                key={`${header}-${idx}`}
                className={`${
                  compact ? 'px-2.5 py-2 text-[11px]' : 'px-3 py-2.5 text-xs'
                } font-semibold text-slate-700 whitespace-nowrap`}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {parsed.rows.map((row, rowIdx) => (
            <tr key={rowIdx} className="hover:bg-slate-50/80 transition-colors">
              {parsed.headers.map((_, colIdx) => {
                const cell = row[colIdx] ?? '';
                const numeric = colIdx > 1 && looksNumeric(cell);
                const isPlaceholder = cell === '...';
                return (
                  <td
                    key={colIdx}
                    className={`${
                      compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs'
                    } ${numeric ? 'text-right font-mono tabular-nums' : 'text-slate-800'} ${
                      isPlaceholder ? 'text-slate-400' : 'text-slate-800'
                    }`}
                  >
                    {cell || '—'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
