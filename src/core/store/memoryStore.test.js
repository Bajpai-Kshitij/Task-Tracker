import { runStoreContract } from './contract.suite.js';
import { createMemoryStore } from './memoryStore.js';

runStoreContract('memory', async () => createMemoryStore());
