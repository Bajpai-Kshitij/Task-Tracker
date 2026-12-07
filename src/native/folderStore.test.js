import { describe, it, expect } from 'vitest';
import { runStoreContract } from '../core/store/contract.suite.js';
import { createFolderStore } from './folderStore.js';
import { createFakeTaskFolder } from './testing/fakeTaskFolder.js';

const URI = 'content://test/tree/primary%3ADocuments%2FTaskTracker';

runStoreContract('android folder (fake plugin)', async () => createFolderStore(createFakeTaskFolder(), URI));

describe('folderStore', () => {
  it('passes the folder uri and a checked path to the plugin', async () => {
    const calls = [];
    const plugin = { readText: async (args) => { calls.push(args); return { exists: false }; } };
    await createFolderStore(plugin, URI).readText('feeds/study.csv');
    expect(calls).toEqual([{ uri: URI, path: 'feeds/study.csv' }]);
  });

  it('never calls the plugin with an unsafe path', async () => {
    const plugin = { writeText: async () => { throw new Error('should not be called'); } };
    await expect(createFolderStore(plugin, URI).writeText('../x', '')).rejects.toThrow(/path/);
  });

  it('requires a folder uri', () => {
    expect(() => createFolderStore(createFakeTaskFolder(), '')).toThrow(/folder/);
  });
});
