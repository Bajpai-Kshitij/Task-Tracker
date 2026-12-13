// App frame: top bar (menu left, profile right), side menu and profile panel.
import { AppIcon, CheckIcon, HabitIcon, ListIcon, MenuIcon, NotesIcon, ReviewIcon, RulesIcon, SettingsIcon, TodayIcon } from './icons.jsx';

export const PAGES = [
  { key: 'today', label: 'Today', Icon: TodayIcon },
  { key: 'habits', label: 'Habits', Icon: HabitIcon },
  { key: 'lists', label: 'Lists', Icon: ListIcon },
  { key: 'notes', label: 'Notes', Icon: NotesIcon },
  { key: 'review', label: 'Review', Icon: ReviewIcon },
];
const LABEL = { personal: 'Personal', work: 'Work' };

export function TopBar({ profile, title, onMenu, onProfile }) {
  return (
    <header className="topbar">
      <button className="icon-btn" aria-label="Menu" onClick={onMenu}><MenuIcon /></button>
      <div className="topbar-title">{title}</div>
      <button className={`avatar ${profile}`} aria-label="Profiles" onClick={onProfile}>{LABEL[profile][0]}</button>
    </header>
  );
}

export function Drawer({ open, page, profile, onPick, onClose }) {
  return (
    <>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={onClose} />
      <nav className={`drawer ${open ? 'open' : ''}`} aria-hidden={!open}>
        <div className="drawer-head"><AppIcon /><span>{LABEL[profile]}</span></div>
        {PAGES.map(({ key, label, Icon }) => (
          <button key={key} className={`drawer-item ${page === key ? 'on' : ''}`} onClick={() => { onPick(key); onClose(); }}>
            <Icon /><span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}

export function ProfileSheet({ open, profile, profiles, onSwitch, onPage, onClose }) {
  return (
    <>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={onClose} />
      <div className={`profile-sheet ${open ? 'open' : ''}`} aria-hidden={!open}>
        <h3>Profiles</h3>
        <p className="muted small">Switch to</p>
        {profiles.map((p) => (
          <button key={p} className={`sheet-item ${p === profile ? 'on' : ''}`} onClick={() => { onSwitch(p); onClose(); }}>
            <span className={`avatar small ${p}`}>{LABEL[p][0]}</span>
            <span className="grow">{LABEL[p]}</span>
            {p === profile && <CheckIcon />}
          </button>
        ))}
        <hr />
        <button className="sheet-item" onClick={() => { onPage('settings'); onClose(); }}><SettingsIcon /><span className="grow">Settings</span></button>
        <button className="sheet-item" onClick={() => { onPage('rules'); onClose(); }}><RulesIcon /><span className="grow">Rules</span></button>
      </div>
    </>
  );
}

export const profileLabel = (p) => LABEL[p];
