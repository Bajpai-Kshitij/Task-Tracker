// Small inline icons (24px, stroke = currentColor).
const I = ({ d, size = 24, fill = 'none', children }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d ? <path d={d} /> : children}
  </svg>
);

export const MenuIcon = () => <I d="M4 6h16M4 12h16M4 18h16" />;
export const SearchIcon = () => <I><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></I>;
export const CloseIcon = () => <I d="M6 6l12 12M18 6L6 18" />;
export const PlusIcon = () => <I d="M12 5v14M5 12h14" />;
export const BackIcon = () => <I d="M15 18l-6-6 6-6" />;
export const TodayIcon = () => <I><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18M9 15l2 2 4-4" /></I>;
export const HabitIcon = () => <I><path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z" /></I>;
export const NotesIcon = () => <I><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h5" /></I>;
export const ReviewIcon = () => <I d="M4 20V10M10 20V4M16 20v-7M22 20H2" />;
export const SettingsIcon = () => <I><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></I>;
export const RulesIcon = () => <I><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" /></I>;
export const CheckIcon = () => <I d="M5 12l5 5L20 7" />;
export const FolderIcon = () => <I d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />;
export const FileIcon = () => <I><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6" /></I>;
export const TableIcon = () => <I><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M9 4v16" /></I>;
export const PdfIcon = () => <I><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 15h2a1.5 1.5 0 0 0 0-3H8v5" /></I>;
export const ImportIcon = () => <I d="M12 3v12M7 10l5 5 5-5M5 21h14" />;
export const PasteIcon = () => <I><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9 4V3h6v1M9 10h6M9 14h6" /></I>;
export const AppIcon = () => <I><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M8 12l3 3 5-6" /></I>;
export const ListIcon = () => <I d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />;
export const GridIcon = () => <I><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /></I>;
export const BulletIcon = () => <I><path d="M10 6h11M10 12h11M10 18h11" /><circle cx="4" cy="6" r="1.2" fill="currentColor" /><circle cx="4" cy="12" r="1.2" fill="currentColor" /><circle cx="4" cy="18" r="1.2" fill="currentColor" /></I>;
export const NumberIcon = () => <I d="M10 6h11M10 12h11M10 18h11M4 4v4M3 18h3l-3 3h3M3.5 10.5a1.5 1.5 0 1 1 2 1.5L3 14h3" />;
export const TaskBoxIcon = () => <I><rect x="3" y="4" width="7" height="7" rx="1.5" /><path d="M4.5 7.5l1.5 1.5 2.5-3M14 7h7M3 17h7M14 17h7" /><rect x="3" y="14" width="7" height="7" rx="1.5" /></I>;
export const IndentIcon = () => <I d="M3 6h18M11 12h10M11 18h10M3 10l4 3-4 3" />;
export const OutdentIcon = () => <I d="M3 6h18M11 12h10M11 18h10M7 10l-4 3 4 3" />;
export const EditIcon = () => <I d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />;
export const MoreIcon = () => <I><circle cx="12" cy="5" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="19" r="1" fill="currentColor" /></I>;
