import { useState } from 'react';
import { prefs } from './prefs.js';
import { PROFILES } from './profileStore.js';
import { useProfile } from './useProfile.js';
import { Today } from './screens/Today.jsx';
import { Matrix } from './screens/Matrix.jsx';
import { Habits } from './screens/Habits.jsx';
import { Notes } from './screens/Notes.jsx';
import { Review } from './screens/Review.jsx';
import { Rules } from './screens/Rules.jsx';
import { Settings } from './screens/Settings.jsx';
import './app.css';

const TABS = ['Today', 'Matrix', 'Habits', 'Notes', 'Review', 'Rules', 'Settings'];
const label = (p) => p[0].toUpperCase() + p.slice(1);

function ProfileScreens({ tab, folder, profile }) {
  const p = useProfile(folder, profile);
  if (tab === 'Today') return <Today profile={profile} {...p} />;
  if (tab === 'Matrix') return <Matrix {...p} />;
  if (tab === 'Habits') return <Habits {...p} />;
  if (tab === 'Notes') return <Notes {...p} />;
  if (tab === 'Review') return <Review {...p} />;
  return <Rules folder={folder} profile={profile} />;
}

export function App() {
  const [folder, setFolder] = useState(prefs.folder);
  const [profile, setProfile] = useState(prefs.profile);
  const [tab, setTab] = useState(folder ? 'Today' : 'Settings');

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
      {tab === 'Settings' && <Settings folder={folder} onFolder={chooseFolder} profile={profile} />}
      {tab !== 'Settings' && (folder
        ? <ProfileScreens key={`${profile}:${tab}`} tab={tab} folder={folder} profile={profile} />
        : <p>Choose a folder in Settings first.</p>)}
    </main>
  );
}
