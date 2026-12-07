import { TaskFolder } from '../native/taskFolder.js';
import { createFolderStore } from '../native/folderStore.js';
import { subStore } from '../core/store/subStore.js';

export const PROFILES = ['personal', 'work'];

/** The store for one profile's folder inside the chosen root folder. */
export function profileStore(folder, profile) {
  return subStore(createFolderStore(TaskFolder, folder.uri), profile);
}
