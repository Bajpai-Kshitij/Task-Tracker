// Small app preferences kept in the WebView's localStorage (not user data).
const get = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
};
const set = (key, value) => localStorage.setItem(key, JSON.stringify(value));

export const prefs = {
  folder: () => get('taskTracker.folder', null),
  setFolder: (f) => set('taskTracker.folder', f),
  profile: () => get('taskTracker.profile', 'personal'),
  setProfile: (p) => set('taskTracker.profile', p),
  lastGoodRules: (profile) => get(`taskTracker.rules.${profile}`, null),
  setLastGoodRules: (profile, rules) => set(`taskTracker.rules.${profile}`, rules),
};
