import { useState } from 'react';
import { TaskFolder } from '../native/taskFolder.js';
import { createFolderStore } from '../native/folderStore.js';
import { selfCheck } from '../native/selfCheck.js';

const KEY = 'taskTracker.folder';

function loadFolder() {
  try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
}

export function App() {
  const [folder, setFolder] = useState(loadFolder);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function choose() {
    setError('');
    try {
      const picked = await TaskFolder.pickFolder();
      localStorage.setItem(KEY, JSON.stringify(picked));
      setFolder(picked);
      setResults(null);
    } catch (e) {
      if (e.code !== 'CANCELLED') setError(e.message);
    }
  }

  async function check() {
    setError('');
    setBusy(true);
    try {
      const access = await TaskFolder.checkFolder({ uri: folder.uri });
      if (!access.ok) throw new Error('No read/write access to this folder. Choose it again.');
      setResults(await selfCheck(createFolderStore(TaskFolder, folder.uri)));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 16, paddingTop: 'max(16px, env(safe-area-inset-top))' }}>
      <h1>Task Tracker</h1>
      <h2>Folder</h2>
      <p>{folder ? folder.name : 'No folder chosen'}</p>
      <button onClick={choose}>{folder ? 'Change folder' : 'Choose folder'}</button>{' '}
      {folder && <button onClick={check} disabled={busy}>{busy ? 'Checking…' : 'Check folder'}</button>}
      {error && <p style={{ color: '#b00020' }}>{error}</p>}
      {results && (
        <ul>
          {results.map((r) => (
            <li key={r.step}>{r.ok ? '✓' : '✗'} {r.step}{r.error ? ` — ${r.error}` : ''}</li>
          ))}
        </ul>
      )}
    </main>
  );
}
