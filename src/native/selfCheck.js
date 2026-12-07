// On-device check of a store, run from Settings → "Check folder".
// Works only inside CHECK_DIR and removes it afterwards, so the user's
// files are never touched.

export const CHECK_DIR = '.tasktracker-check';

const SAMPLE = 'id,title\r\nt-1,"a, b"\nüñí ✓\n';

/**
 * @param {import('../core/store/port.js').Store} store
 * @returns {Promise<{step: string, ok: boolean, error?: string}[]>}
 */
export async function selfCheck(store) {
  const results = [];
  const step = async (name, fn) => {
    try { await fn(); results.push({ step: name, ok: true }); } catch (e) {
      results.push({ step: name, ok: false, error: String((e && e.message) || e) });
    }
  };
  const expectEqual = (actual, expected) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
  };
  const a = `${CHECK_DIR}/a.csv`;
  const b = `${CHECK_DIR}/sub/b.md`;

  await step('missing file reads as empty', async () => expectEqual(await store.readText(a), null));
  await step('write and read back exactly', async () => {
    await store.writeText(a, SAMPLE);
    expectEqual(await store.readText(a), SAMPLE);
  });
  await step('overwrite', async () => {
    await store.writeText(a, 'two');
    expectEqual(await store.readText(a), 'two');
  });
  await step('list a folder', async () => expectEqual(await store.list(CHECK_DIR), [{ name: 'a.csv', isDir: false }]));
  await step('rename into a new folder', async () => {
    await store.rename(a, b);
    expectEqual(await store.readText(b), 'two');
    expectEqual(await store.readText(a), null);
  });
  await step('refuse to remove a non-empty folder', async () => {
    let refused = false;
    try { await store.remove(`${CHECK_DIR}/sub`); } catch { refused = true; }
    if (!refused) throw new Error('folder with a file was removed');
  });

  // Clean up whatever exists, whichever steps failed.
  await step('clean up', async () => {
    for (const p of [a, b]) await store.remove(p);
    await store.remove(`${CHECK_DIR}/sub`);
    await store.remove(CHECK_DIR);
    expectEqual(await store.list(CHECK_DIR), []);
  });
  return results;
}
