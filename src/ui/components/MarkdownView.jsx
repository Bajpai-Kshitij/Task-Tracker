// Renders parsed Markdown as React elements (no raw HTML).
import { parseBlocks, parseInline } from '../../core/notes/blocks.js';

function Inline({ text, onWiki }) {
  return parseInline(text).map((t, i) => {
    switch (t.type) {
      case 'bold': return <strong key={i}>{t.text}</strong>;
      case 'em': return <em key={i}>{t.text}</em>;
      case 'code': return <code key={i}>{t.text}</code>;
      case 'link': return <a key={i} href={t.href} target="_blank" rel="noopener noreferrer">{t.text}</a>;
      case 'wiki': return <a key={i} href="#" className="wiki" onClick={(e) => { e.preventDefault(); onWiki(t.target); }}>{t.text}</a>;
      default: return <span key={i}>{t.text}</span>;
    }
  });
}

export function MarkdownView({ text, onToggle, onWiki }) {
  return (
    <div className="md">
      {parseBlocks(text).map((b) => {
        const pad = { paddingLeft: `${(b.indent ?? 0) * 1.2}em` };
        switch (b.type) {
          case 'heading': { const H = `h${Math.min(b.level + 1, 6)}`; return <H key={b.line}><Inline text={b.text} onWiki={onWiki} /></H>; }
          case 'task': return (
            <label key={b.line} className="md-task" style={pad}>
              <input type="checkbox" checked={b.checked} onChange={(e) => onToggle(b.line, e.target.checked)} />{' '}
              <span className={b.checked ? 'checked' : ''}><Inline text={b.text} onWiki={onWiki} /></span>
            </label>
          );
          case 'bullet': return <div key={b.line} className="md-bullet" style={pad}>{b.ordered ? `${b.number}.` : '•'} <Inline text={b.text} onWiki={onWiki} /></div>;
          case 'quote': return <blockquote key={b.line}><Inline text={b.text} onWiki={onWiki} /></blockquote>;
          case 'code': return <pre key={b.line}><code>{b.text}</code></pre>;
          case 'hr': return <hr key={b.line} />;
          default: return <p key={b.line}>{b.text.split('\n').map((l, i) => <span key={i}>{i > 0 && <br />}<Inline text={l} onWiki={onWiki} /></span>)}</p>;
        }
      })}
    </div>
  );
}
