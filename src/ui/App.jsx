import { useState } from 'react';
import { prefs } from './prefs.js';
import { PROFILES } from './profileStore.js';
import { Rules } from './screens/Rules.jsx';
import { Settings } from './screens/Settings.jsx';
import './app.css';

const TABS = ['Rules', 'Settings'];
const label = (p) => p[0].toUpperCase() + p.slice(1);

export function App() {
  const [folder, setFolder] = useState(prefs.folder);
  const [profile, setProfile] = useState(prefs.profile);
  const [tab, setTab] = useState(folder ? 'Rules' : 'Settings');

  const chooseProfile = (p) => { prefs.setProfile(p); setProfile(p); };
  const chooseFolder = (f) => { prefs.setFolder(f); setFolder(f); };

  return (
    <main>
      <header>
        <div className="segmented">
          {PROFILES.map((p) => (
            <button key={p} className={p === profile ? 'on' : ''} onClick={() => chooseProfile(p)}>{label(p)}</button>
          ))}
        </div>
        <nav>
          {TABS.map((t) => (
            <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>
          ))}
        </nav>
      </header>
      {tab === 'Settings' && <Settings folder={folder} onFolder={chooseFolder} />}
      {tab === 'Rules' && (folder
        ? <Rules key={profile} folder={folder} profile={profile} />
        : <p>Choose a folder in Settings first.</p>)}
    </main>
  );
}
