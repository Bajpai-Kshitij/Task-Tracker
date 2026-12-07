import { useCallback, useEffect, useState } from 'react';
import { loadRules, RULES_FILE } from '../../core/rules/rules.js';
import { describeRules } from '../../core/rules/describe.js';
import { prefs } from '../prefs.js';
import { profileStore } from '../profileStore.js';

const SOURCE = {
  'last-good': 'Using the last version that worked until these are fixed.',
  default: 'Using the default rules until these are fixed.',
};

export function Rules({ folder, profile }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setError('');
    try {
      const result = await loadRules(profileStore(folder, profile), prefs.lastGoodRules(profile));
      if (result.errors.length === 0) prefs.setLastGoodRules(profile, result.rules);
      setState(result);
    } catch (e) {
      setError(e.message);
    }
  }, [folder, profile]);

  useEffect(() => { reload(); }, [reload]);

  return (
    <section>
      <p className="muted">From {profile}/{RULES_FILE}. Edit it in any text editor, then tap Reload.</p>
      <button onClick={reload}>Reload</button>
      {error && <p className="error">{error}</p>}
      {state && state.errors.length > 0 && (
        <div className="error">
          <p>{RULES_FILE} has {state.errors.length} mistake{state.errors.length === 1 ? '' : 's'}. {SOURCE[state.source]}</p>
          <ul>{state.errors.map((e, i) => <li key={i}>Line {e.line}: {e.message}</li>)}</ul>
        </div>
      )}
      {state && describeRules(state.rules).map((s) => (
        <div key={s.section}>
          <h3>{s.section}</h3>
          <ul>{s.lines.map((line) => <li key={line}>{line}</li>)}</ul>
        </div>
      ))}
    </section>
  );
}
