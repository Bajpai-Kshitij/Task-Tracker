// Plain-text Markdown editor with a floating list toolbar. Enter on a list
// line continues the list; Enter on an empty item ends it.
import { useLayoutEffect, useRef, useState } from 'react';
import { afterNewline, applyList, indentLines } from '../../core/notes/editor.js';
import { BulletIcon, IndentIcon, NumberIcon, OutdentIcon, TaskBoxIcon } from '../icons.jsx';

export function NoteEditor({ initial, onChange, autoFocus }) {
  const [value, setValue] = useState(initial);
  const ta = useRef(null);
  const selection = useRef(null);

  useLayoutEffect(() => {
    if (selection.current && ta.current) {
      ta.current.setSelectionRange(selection.current[0], selection.current[1]);
      selection.current = null;
    }
  }, [value]);

  const update = (text, start, end = start) => {
    selection.current = [start, end];
    setValue(text);
    onChange(text);
  };

  const handleChange = (e) => {
    const next = e.target.value;
    const pos = e.target.selectionStart;
    // Works with every keyboard: look at what was typed, not at key events.
    if (next.length === value.length + 1 && next[pos - 1] === '\n' && next.slice(0, pos - 1) + next.slice(pos) === value) {
      const r = afterNewline(next, pos);
      if (r) { update(r.text, r.start); return; }
    }
    setValue(next);
    onChange(next);
  };

  const tool = (fn) => ({
    onPointerDown: (e) => e.preventDefault(), // keep the keyboard and selection
    onClick: () => {
      const el = ta.current;
      const r = fn(value, el.selectionStart, el.selectionEnd);
      update(r.text, r.start, r.end);
      el.focus();
    },
  });

  return (
    <div className="editor-wrap">
      <textarea ref={ta} className="editor" value={value} onChange={handleChange} autoFocus={autoFocus} placeholder="Start writing…" />
      <div className="format-bar" role="toolbar" aria-label="Formatting">
        <button aria-label="Bullets" {...tool((t, s, e) => applyList(t, s, e, 'bullet'))}><BulletIcon /></button>
        <button aria-label="Numbers" {...tool((t, s, e) => applyList(t, s, e, 'number'))}><NumberIcon /></button>
        <button aria-label="Checkboxes" {...tool((t, s, e) => applyList(t, s, e, 'task'))}><TaskBoxIcon /></button>
        <button aria-label="Outdent" {...tool((t, s, e) => indentLines(t, s, e, -1))}><OutdentIcon /></button>
        <button aria-label="Indent" {...tool((t, s, e) => indentLines(t, s, e, 1))}><IndentIcon /></button>
      </div>
    </div>
  );
}
