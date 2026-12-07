import { afterAll } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStoreContract } from '../src/core/store/contract.suite.js';
import { createNodeFileStore } from './nodeFileStore.js';

const roots = [];
afterAll(async () => { await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true }))); });

runStoreContract('node file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'task-tracker-test-'));
  roots.push(root);
  return createNodeFileStore(root);
});
