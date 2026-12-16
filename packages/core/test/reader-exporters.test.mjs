import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildConversation, createZip, buildArchiveEntries, readArchive, readZip, exportAs, toHtml, bytesToBase64, ArchiveError } from '../dist/index.js';

async function sample() {
  const c = await buildConversation({ sourcePlatform: 'claude', conversationId: 'c1', title: '<script>alert(1)</script>', messages: [
    { role: 'user', content: 'hi <img src=x onerror=alert(1)>' },
    { role: 'assistant', content: 'code:\n```js\nconsole.log("<b>")\n```' },
  ] });
  c.messages[0].attachments.push({ id: 'a', filename: 'a.txt', mimeType: 'text/plain', byteSize: 3, archivePath: 'attachments/001-a.txt' });
  c.files = { 'attachments/001-a.txt': bytesToBase64(new TextEncoder().encode('abc')) };
  c.manifest.exportedAt = '2026-12-15T00:00:00.000Z';
  return c;
}

test('archive round trip: written zip reads back to the same conversation', async () => {
  const c = await sample();
  const { conv } = await readArchive(createZip(buildArchiveEntries(c)));
  assert.equal(conv.messages.length, 2);
  assert.equal(conv.messages[1].content, c.messages[1].content);
  assert.equal(conv.files['attachments/001-a.txt'], c.files['attachments/001-a.txt']);
  assert.equal(conv.manifest.missingAttachmentCount, 0);
});

test('reader refuses unsafe paths, too many entries, oversize, and non-archives', async () => {
  await assert.rejects(readArchive(createZip([{ path: '../evil.txt', content: 'x' }])), ArchiveError);
  await assert.rejects(readZip(createZip(Array.from({ length: 6 }, (_, i) => ({ path: `f${i}`, content: 'x' }))), { maxEntries: 5, maxEntryBytes: 100, maxTotalBytes: 1000 }), /Too many/);
  await assert.rejects(readZip(createZip([{ path: 'big', content: 'x'.repeat(200) }]), { maxEntries: 5, maxEntryBytes: 100, maxTotalBytes: 1000 }), /larger/);
  await assert.rejects(readArchive(new TextEncoder().encode('hello')), /Not a zip/);
  await assert.rejects(readArchive(createZip([{ path: 'x.json', content: '{}' }])), /manifest/);
});

test('reader inflates deflated entries (archives re-zipped by other tools)', async () => {
  const text = 'hello hello hello hello';
  const cs = new CompressionStream('deflate-raw');
  const deflated = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(cs)).arrayBuffer());
  const zip = createZip([{ path: 'a.txt', content: deflated }]);
  // Patch method to 8 (deflate) and the uncompressed size in both headers.
  const dv = new DataView(zip.buffer);
  dv.setUint16(8, 8, true); dv.setUint32(22, text.length, true);
  const cd = dv.getUint32(zip.length - 6, true);
  dv.setUint16(cd + 10, 8, true); dv.setUint32(cd + 24, text.length, true);
  const [e] = await readZip(zip);
  assert.equal(new TextDecoder().decode(e.bytes), text);
});

test('exports: HTML escapes everything and blocks scripts; md/json/txt carry the messages', async () => {
  const c = await sample();
  const html = toHtml(c);
  assert.doesNotMatch(html, /<script>alert|<img src=x/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /<pre><code>console.log\(&quot;&lt;b&gt;&quot;\)/);
  assert.match(exportAs(c, 'md').text, /## 1\. User/);
  assert.equal(JSON.parse(exportAs(c, 'json').text).messages.length, 2);
  assert.equal(JSON.parse(exportAs(c, 'json').text).files, undefined);
  assert.match(exportAs(c, 'txt').text, /\[2\] Assistant/);
});
