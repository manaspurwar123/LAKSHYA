import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

type Segment =
  | { kind: 'text'; value: string }
  | { kind: 'inline'; value: string }
  | { kind: 'block'; value: string };

function tokenizeMath(input: string): Segment[] {
  const segments: Segment[] = [];
  let cursor = 0;
  const regex = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > cursor) {
      segments.push({ kind: 'text', value: input.slice(cursor, match.index) });
    }
    if (match[1] !== undefined) {
      segments.push({ kind: 'block', value: match[1] });
    } else if (match[2] !== undefined) {
      segments.push({ kind: 'inline', value: match[2] });
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < input.length) {
    segments.push({ kind: 'text', value: input.slice(cursor) });
  }
  return segments;
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  const segments = useMemo(() => tokenizeMath(text || ''), [text]);

  return (
    <span className={`whitespace-pre-wrap break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'text') {
          return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
        }
        try {
          const html = katex.renderToString(seg.value, {
            displayMode: seg.kind === 'block',
            throwOnError: false,
            strict: false,
          });
          return (
            <span
              key={idx}
              className={seg.kind === 'block' ? 'block my-2 overflow-x-auto' : 'inline-block align-middle mx-0.5'}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        } catch {
          return <code key={idx}>{seg.value}</code>;
        }
      })}
    </span>
  );
};
