import { useEffect, useState } from 'react';
import { prefs } from './prefs.js';
import { PROFILES } from './profileStore.js';
import { useProfile } from './useProfile.js';
import { Drawer, ProfileSheet, TopBar, profileLabel } from './Shell.jsx';
import { Today } from './screens/Today.jsx';
import { Habits } from './screens/Habits.jsx';
import { Notes } from './screens/Notes.jsx';
import { Review } from './screens/Review.jsx';
import { Lists } from './screens/Lists.jsx';
import { NoteLinkContext, TitleContext } from './title.js';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { Rules } from './screens/Rules.jsx';
import { Settings } from './screens/Settings.jsx';
import { TaskFolder } from '../native/taskFolder.js';
import { createFolderStore } from '../native/folderStore.js';
import { migrateProfileNotes } from '../core/notes/notes.js';
import './app.css';

const TITLES = { today: 'Today', habits: 'Habits', lists: 'Lists', notes: 'Notes', review: 'Review', rules: 'Rules', settings: 'Settings' };

function ProfilePage({ page, folder, profile }) {
  const p = useProfile(folder, profile);
  if (page === 'today') return <Today profile={profile} {...p} />;
  if (page === 'habits') return <Habits {...p} />;
  if (page === 'review') return <Review {...p} />;
  if (page === 'lists') return <Lists {...p} folder={folder} />;
  return <Rules folder={folder} profile={profile} />;
}

export function App() {
  const [folder, setFolder] = useState(prefs.folder);
  const [profile, setProfile] = useState(prefs.profile);
  const [page, setPage] = useState(folder ? 'today' : 'settings');
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [title, setTitle] = useState(null);
  const [noteRequest, setNoteRequest] = useState(null);
  const openNote = (name) => { setNoteRequest(name); setPage('notes'); };

  // Notes used to live inside each profile; move them to the shared notes/ once.
  useEffect(() => {
    if (!folder) return;
    const root = createFolderStore(TaskFolder, folder.uri);
    (async () => {
      for (const p of PROFILES) await migrateProfileNotes(root, p, profileLabel(p)).catch(() => 0);
    })();
  }, [folder]);

  const switchProfile = (p) => { prefs.setProfile(p); setProfile(p); };
  const chooseFolder = (f) => { prefs.setFolder(f); setFolder(f); };

  let body;
  if (page === 'settings') body = <Settings folder={folder} onFolder={chooseFolder} profile={profile} />;
  else if (!folder) body = <p className="empty">Choose a folder in Settings first.</p>;
  else if (page === 'notes') body = <Notes folder={folder} openRequest={noteRequest} onOpened={() => setNoteRequest(null)} />;
  else body = <ProfilePage key={`${profile}:${page}`} page={page} folder={folder} profile={profile} />;

  return (
    <TitleContext.Provider value={setTitle}>
    <NoteLinkContext.Provider value={openNote}>
    <div className="app">
      <TopBar profile={profile} title={title ?? TITLES[page]} onMenu={() => setDrawer(true)} onProfile={() => setSheet(true)} />
      <Drawer open={drawer} page={page} profile={profile} onPick={setPage} onClose={() => setDrawer(false)} />
      <ProfileSheet open={sheet} profile={profile} profiles={PROFILES} onSwitch={switchProfile} onPage={setPage} onClose={() => setSheet(false)} />
      <main><ErrorBoundary resetKey={`${page}:${profile}`}>{body}</ErrorBoundary></main>
    </div>
    </NoteLinkContext.Provider>
    </TitleContext.Provider>
  );
}
