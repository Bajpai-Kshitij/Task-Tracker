import { useState } from 'react';
import { TaskFolder } from '../../native/taskFolder.js';
import { createFolderStore } from '../../native/folderStore.js';
import { selfCheck } from '../../native/selfCheck.js';
import { askNotificationPermission } from '../notifications.js';
import { ImportObsidian } from '../components/ImportObsidian.jsx';

export function Settings({ folder, onFolder, profile }) {
  const [notify, setNotify] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function choose() {
    setError('');
    try {
      onFolder(await TaskFolder.pickFolder());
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
    <section>
      <h2>Folder</h2>
      <p>{folder ? folder.name : 'No folder chosen'}</p>
      <button onClick={choose}>{folder ? 'Change folder' : 'Choose folder'}</button>{' '}
      {folder && <button onClick={check} disabled={busy}>{busy ? 'Checking…' : 'Check folder'}</button>}
      {error && <p className="error">{error}</p>}
      {results && (
        <ul>
          {results.map((r) => (
            <li key={r.step}>{r.ok ? '✓' : '✗'} {r.step}{r.error ? ` — ${r.error}` : ''}</li>
          ))}
        </ul>
      )}
      <h2>Notifications</h2>
      <p className="muted">Evening habit prompt, 09:00 reminders, and the end of a focus session.</p>
      <button onClick={async () => setNotify((await askNotificationPermission()) ? 'Allowed.' : 'Not allowed. You can allow it in Android settings.')}>Allow notifications</button>
      {notify && <p>{notify}</p>}
      {folder && <ImportObsidian folder={folder} profile={profile} />}
    </section>
  );
}
