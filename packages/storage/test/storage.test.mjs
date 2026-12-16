import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { buildConversation, bytesToBase64 } from '../../core/dist/index.js';
import { FerryStore, MemoryBackend, IdbBackend, migrateLegacy, recordId, memoryContext, projectContext, newProject } from '../dist/index.js';

const b = (s) => bytesToBase64(new TextEncoder().encode(s));

async function conv(platform, id, files = {}, n = 2) {
  const c = await buildConversation({ sourcePlatform: platform, conversationId: id, title: `T ${id}`, messages: Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `${id} hello ${i}` })) });
  let k = 0;
  for (const [name, data] of Object.entries(files)) {
    const path = `attachments/${String(++k).padStart(3, '0')}-${name}`;
    c.messages[0].attachments.push({ id: name, filename: name, mimeType: 'text/plain', byteSize: data.length, archivePath: path });
    c.files = { ...(c.files ?? {}), [path]: b(data) };
  }
  c.manifest.exportedAt = new Date().toISOString();
  return c;
}

for (const [label, make] of [['memory', () => new MemoryBackend()], ['indexeddb', () => new IdbBackend(indexedDB, `t${Math.random()}`)]]) {
  test(`${label}: same id on two platforms never collides; recapture bumps version`, async () => {
    const s = new FerryStore(make());
    await s.saveCapture(await conv('chatgpt', 'abc'));
    await s.saveCapture(await conv('claude', 'abc'));
    const again = await s.saveCapture(await conv('chatgpt', 'abc', {}, 4));
    assert.equal((await s.records()).length, 2);
    assert.equal(again.version, 2);
    assert.equal((await s.load(recordId('chatgpt', 'abc'))).messages.length, 4);
    assert.equal((await s.load(recordId('claude', 'abc'))).messages.length, 2);
  });

  test(`${label}: files are stored once and garbage-collected by reference count`, async () => {
    const db = make();
    const s = new FerryStore(db);
    await s.saveCapture(await conv('chatgpt', 'a', { 'x.txt': 'same bytes', 'y.txt': 'only a' }));
    await s.saveCapture(await conv('gemini', 'b', { 'copy-of-x.txt': 'same bytes' }));
    assert.equal((await db.keys('blobs')).length, 2);
    // Recapture of a with the same files: refs unchanged, still two blobs.
    await s.saveCapture(await conv('chatgpt', 'a', { 'x.txt': 'same bytes', 'y.txt': 'only a' }));
    assert.equal((await db.keys('blobs')).length, 2);
    await s.remove([recordId('chatgpt', 'a')]);
    assert.equal((await db.keys('blobs')).length, 1, 'shared file kept for b, a-only file deleted');
    const back = await s.load(recordId('gemini', 'b'));
    assert.equal(atob(Object.values(back.files)[0]), 'same bytes');
    await s.remove([recordId('gemini', 'b')]);
    assert.equal((await db.keys('blobs')).length, 0);
  });
}

test('retention: count, age, none; starred and in-use records are kept', async () => {
  let now = Date.parse('2026-12-01T00:00:00Z');
  const s = new FerryStore(new MemoryBackend(), () => now);
  for (let i = 0; i < 5; i++) { now += 3600_000; await s.saveCapture(await conv('chatgpt', `c${i}`)); }
  await s.update(recordId('chatgpt', 'c0'), { starred: true });
  assert.deepEqual((await s.applyRetention('last10')), []);
  const dropped = await s.applyRetention('last100'.replace('100', '2'), new Set([recordId('chatgpt', 'c1')]));
  assert.deepEqual(dropped.sort(), ['chatgpt:c2']);
  now += 2 * 864e5;
  assert.deepEqual((await s.applyRetention('24h')).sort(), ['chatgpt:c1', 'chatgpt:c3', 'chatgpt:c4']);
  assert.deepEqual(await s.applyRetention('manual'), []);
  await s.applyRetention('none');
  assert.deepEqual((await s.records()).map((r) => r.id), ['chatgpt:c0']);
});

test('search: terms, filters, snippets, starred', async () => {
  const s = new FerryStore(new MemoryBackend());
  const a = await conv('chatgpt', 'a'); a.messages[1].content = 'We picked IndexedDB for storage because quota.';
  const c = await conv('claude', 'c'); c.messages[0].content = 'storage plan for the website';
  await s.saveCapture(a); await s.saveCapture(c);
  await s.markTransferred('chatgpt:a', 'claude', 'done');
  const hits = await s.search('storage');
  assert.equal(hits.length, 2);
  assert.equal((await s.search('indexeddb quota')).length, 1);
  assert.equal((await s.search('storage', { platform: 'claude' })).length, 1);
  assert.equal((await s.search('', { target: 'claude' }))[0].record.id, 'chatgpt:a');
  assert.equal((await s.search('indexeddb'))[0].snippets[0].match, 'indexeddb');
});

test('storage full: the write fails as a whole and nothing half-written remains', async () => {
  const db = new MemoryBackend();
  const s = new FerryStore(db);
  await s.saveCapture(await conv('chatgpt', 'small'));
  db.quotaBytes = (await db.estimate()).usage + 200;
  await assert.rejects(s.saveCapture(await conv('chatgpt', 'big', { 'big.txt': 'x'.repeat(5000) })), /quota/i);
  assert.equal((await s.records()).length, 1);
  assert.equal((await db.keys('blobs')).length, 0);
});

test('export / import round trip with projects and memory', async () => {
  const s = new FerryStore(new MemoryBackend());
  await s.saveCapture(await conv('chatgpt', 'a', { 'f.txt': 'file' }));
  await s.put('projects', newProject('Ferry AI', 'p1'));
  await s.update('chatgpt:a', { projectId: 'p1', starred: true });
  const dump = JSON.parse(JSON.stringify(await s.exportAll()));
  const t = new FerryStore(new MemoryBackend());
  assert.deepEqual(await t.importAll(dump), { imported: 1, skipped: 0 });
  const r = await t.record('chatgpt:a');
  assert.equal(r.projectId, 'p1');
  assert.equal(r.starred, true);
  assert.equal(Object.keys((await t.load('chatgpt:a')).files).length, 1);
  assert.equal((await t.list('projects'))[0].name, 'Ferry AI');
  assert.deepEqual(await t.importAll(dump), { imported: 0, skipped: 1 });
  await assert.rejects(t.importAll({ nope: 1 }), /Not a Ferry history/);
  await t.del('projects', 'p1');
  assert.equal((await t.record('chatgpt:a')).projectId, null);
});

function legacyKV(data) {
  const store = { ...data };
  return { store, async get(k) { const ks = Array.isArray(k) ? k : [k]; return Object.fromEntries(ks.filter((x) => x in store).map((x) => [x, structuredClone(store[x])])); }, async set(i) { Object.assign(store, structuredClone(i)); }, async remove(k) { for (const x of Array.isArray(k) ? k : [k]) delete store[x]; } };
}

test('migration from 0.1.x: moved, verified, old keys removed only after verification', async () => {
  const a = await conv('chatgpt', 'a', { 'f.txt': 'file' });
  const c = await conv('kimi', 'c');
  const kv = legacyKV({ ferryHistory: [{ id: 'c', platform: 'kimi', ferriedTo: 'claude' }, { id: 'a', platform: 'chatgpt' }], 'ferryConv:a': a, 'ferryConv:c': c, ferryConversation: c, ferryLang: 'zh' });
  const s = new FerryStore(new MemoryBackend());
  const r = await migrateLegacy(kv, s);
  assert.deepEqual(r, { status: 'done', moved: 2 });
  assert.deepEqual(Object.keys(kv.store).sort(), ['ferryLang', 'ferryLegacyIndexBackup']);
  assert.equal((await s.records())[0].id, 'kimi:c');
  assert.equal((await s.record('kimi:c')).lastTarget, 'claude');
  assert.equal((await migrateLegacy(kv, s)).status, 'already');
});

test('migration failure leaves the old data untouched', async () => {
  const a = await conv('chatgpt', 'a');
  const kv = legacyKV({ ferryHistory: [{ id: 'a', platform: 'chatgpt' }], 'ferryConv:a': a });
  const db = new MemoryBackend();
  db.quotaBytes = 10;
  const s = new FerryStore(db);
  const r = await migrateLegacy(kv, s);
  assert.equal(r.status, 'failed');
  assert.ok(kv.store['ferryConv:a'] && kv.store.ferryHistory);
});

test('memory and project context text', async () => {
  const txt = memoryContext([{ id: '1', category: 'language', text: 'Answer in Chinese' }, { id: '2', category: 'about', text: 'secret', sensitive: true }, { id: '3', category: 'other', label: 'Pets', text: 'a cat' }], 'en');
  assert.match(txt, /Language: Answer in Chinese/);
  assert.match(txt, /Pets: a cat/);
  assert.doesNotMatch(txt, /secret/);
  const p = { ...newProject('Ferry', 'p'), stack: 'WXT, TypeScript', nextSteps: 'ship 0.2' };
  const md = projectContext(p, [{ title: 'Plan', platform: 'claude', conv: await conv('claude', 'x') }], 'zh');
  assert.match(md, /# 项目: Ferry/);
  assert.match(md, /## 技术栈\n\nWXT, TypeScript/);
  assert.match(md, /### Plan \(claude\)/);
});

test('lifecycle: shared files survive deleting one record and go with the last; clear history keeps projects; wipe all keeps only the schema marker', async () => {
  const s = new FerryStore(new IdbBackend(indexedDB, `w${Math.random()}`));
  await s.saveCapture(await conv('chatgpt', 'one', { 'same.txt': 'shared bytes' }));
  await s.saveCapture(await conv('claude', 'two', { 'same.txt': 'shared bytes', 'own.txt': 'mine' }));
  assert.equal((await s.usage()).files, 2);
  await s.remove([recordId('chatgpt', 'one')]);
  assert.equal((await s.usage()).files, 2, 'the shared file is still used by the other record');
  assert.ok((await s.load(recordId('claude', 'two'))).files);
  await s.remove([recordId('claude', 'two')]);
  assert.equal((await s.usage()).files, 0, 'no orphan files');
  assert.deepEqual(await s.search('hello'), [], 'no orphan search entries');

  await s.saveCapture(await conv('chatgpt', 'three', { 'x.txt': 'x' }));
  await s.put('projects', newProject('Ferry'));
  await s.put('memory', { id: 'm1', name: 'Dev', items: [] });
  await s.setMeta('schemaVersion', 2);
  await s.clearHistory();
  const inv = await s.inventory();
  assert.deepEqual([inv.records, inv.files, inv.projects, inv.memory], [0, 0, 1, 1]);
  await s.wipeAll();
  const inv2 = await s.inventory();
  assert.deepEqual([inv2.records, inv2.files, inv2.projects, inv2.memory, inv2.presets], [0, 0, 0, 0, 0]);
  assert.equal(await s.meta('schemaVersion'), 2);
});

test('temporary selection never indexes, changes or removes a saved chat with the same source ID', async () => {
  const store = new FerryStore(new MemoryBackend());
  const old = await store.saveCapture(await conv('kimi', 'same'));
  const draft = await store.stage(await conv('kimi', 'same', { 'secret.txt': 'only here' }, 4), {});
  assert.notEqual(draft.id, old.id);
  assert.equal((await store.records()).length, 1);
  assert.equal((await store.load(draft.id)).messages.length, 4);
  assert.equal((await store.db.keys('blobs')).length, 0);
  await store.remove([draft.id]);
  assert.equal(await store.load(draft.id), undefined);
  assert.equal((await store.load(old.id)).messages.length, 2);
});
