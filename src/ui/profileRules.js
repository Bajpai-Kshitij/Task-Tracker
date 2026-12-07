import { loadRules } from '../core/rules/rules.js';
import { prefs } from './prefs.js';

/** Loads a profile's rules, remembering the last version without mistakes. */
export async function loadProfileRules(store, profile) {
  const result = await loadRules(store, prefs.lastGoodRules(profile));
  if (result.errors.length === 0) prefs.setLastGoodRules(profile, result.rules);
  return result;
}
