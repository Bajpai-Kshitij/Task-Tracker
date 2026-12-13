// Choose how a list is revised. Value shape:
// { revision: 'off'|'spaced'|'mix'|'pattern', days: '1, 3, 7, 21', mixEvery: '2', patternAfter: '7' }
const PRESETS = [
  ['1, 3, 7, 21', 'Classic'],
  ['1, 3, 5, 7', 'Short'],
  ['1, 7, 30, 90', 'Long-term'],
];
const METHODS = [
  ['off', 'Off', 'No revision.'],
  ['spaced', 'Spaced days', 'A finished item comes back as "Revise: X" after these days. Good for theory.'],
  ['mix', 'Random mix', 'Every few days one random finished item comes back as "Re-solve: X", mixing topics. Good for coding.'],
  ['pattern', 'Pattern practice', 'When every item of a pattern (Markdown heading, or "pattern" column) is done, one comes back to re-solve, with a link to the pattern note.'],
];

export function revisionFromRule(rule, method) {
  return {
    revision: method,
    days: (rule.revise_after_days.length ? rule.revise_after_days : [1, 3, 7, 21]).join(', '),
    mixEvery: String(rule.mix_every_days ?? 2),
    patternAfter: String(rule.pattern_after_days ?? 7),
  };
}

/** Settings to write into rules.yaml for this choice. */
export function revisionSettings(v) {
  const days = v.days.split(/[\s,]+/).filter(Boolean).map(Number);
  return {
    revision: v.revision,
    revise_after_days: v.revision === 'spaced' ? days : [],
    mix_every_days: Math.max(1, parseInt(v.mixEvery, 10) || 2),
    pattern_after_days: Math.max(1, parseInt(v.patternAfter, 10) || 7),
  };
}

export function RevisionPicker({ value, onChange }) {
  const set = (k, val) => onChange({ ...value, [k]: val });
  const help = METHODS.find(([k]) => k === value.revision)?.[2];
  return (
    <div className="field">Revision
      <div className="tabs wrap">{METHODS.map(([k, label]) => <button key={k} className={value.revision === k ? 'on' : ''} onClick={() => set('revision', k)}>{label}</button>)}</div>
      <span className="muted small">{help}</span>
      {value.revision === 'spaced' && (
        <>
          <div className="chips">{PRESETS.map(([d, label]) => (
            <button key={d} className={value.days === d ? 'primary' : ''} onClick={() => set('days', d)}>{label} · {d}</button>
          ))}</div>
          <input value={value.days} onChange={(e) => set('days', e.target.value)} placeholder="Your own days, e.g. 2, 5, 12" />
        </>
      )}
      {value.revision === 'mix' && <label className="field">Every how many days<input inputMode="numeric" value={value.mixEvery} onChange={(e) => set('mixEvery', e.target.value)} /></label>}
      {value.revision === 'pattern' && <label className="field">Days after a pattern is finished<input inputMode="numeric" value={value.patternAfter} onChange={(e) => set('patternAfter', e.target.value)} /></label>}
    </div>
  );
}
