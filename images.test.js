import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createImageStore, MAX_IMAGE_REQUEST } from './images.js';

// Generated solid-color fixtures, not user photos.
const opaque = 'UklGRjIAAABXRUJQVlA4ICYAAABwAQCdASoCAAIAAUAmJaACdAFAAAD+8Gq5G/+dg/+9H/pj1EAAAA==';
const alpha = 'UklGRlIAAABXRUJQVlA4WAoAAAAQAAAAAQAAAQAAQUxQSAUAAAAAWlpaWgBWUDggJgAAAHABAJ0BKgIAAgABQCYloAJ0AYhAAP7warkb/5+Z/8e//s/rAAAA';
const lossless = 'UklGRh4AAABXRUJQVlA4TBEAAAAvAUAAEAdQvF70q1qBiOh/AAA=';
const tooWide = 'UklGRmQAAABXRUJQVlA4IFgAAAAQBwCdASqxBAEAPm02mUmkIyKhIGgAgA2JaW7hdUAAO6HVUmyYh1VJsmIdVSbJiHVUmyYh1VJsmIdVSbJiHVUmIAD+/sLik3P//5Sv/jd/uy3gAAAAAAAA';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'market-day-images-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, 'photos');
  return { dir, root, store: createImageStore(root) };
}

test('catalog photos survive a store restart and serve an exact WebP response', t => {
  const { root, store } = fixture(t);
  const ids = [opaque, alpha, lossless].map(photo => store.write(photo).id);
  assert.equal(new Set(ids).size, 3);
  for (const [index, photo] of [opaque, alpha, lossless].entries()) {
    const image = createImageStore(root).read(ids[index]);
    assert.equal(image.mime, 'image/webp');
    assert.equal(image.bytes.toString('base64'), photo);
  }
  assert.equal(readdirSync(root).length, 3);
  store.remove(ids[1]);
  store.remove(ids[1]);
  assert.equal(store.read(ids[1]), null);
  assert.equal(readdirSync(root).length, 2);
});

test('rejects unsafe ids without reading or removing files outside the store', t => {
  const { dir, root, store } = fixture(t);
  mkdirSync(root);
  writeFileSync(join(dir, 'neighbor.webp'), Buffer.from(opaque, 'base64'));
  for (const token of [null, 42, '../neighbor', root + '/../neighbor', '0000', '57b8f67c-6ce0-465b-8513-1b36db556633\n']) {
    assert.equal(store.read(token), null);
    store.remove(token);
  }
  assert.ok(readdirSync(dir).includes('neighbor.webp'));
});

test('rejects malformed, unsupported, oversized and off-limit raster uploads', t => {
  const { store } = fixture(t);
  const badRiff = Buffer.from(opaque, 'base64');
  badRiff.writeUInt32LE(0, 4);
  const flags = Buffer.from(alpha, 'base64');
  flags[20] |= 2; // Animated extended flag.
  for (const input of ['', null, opaque + '\n', tooWide, badRiff.toString('base64'), flags.toString('base64'),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')]) {
    assert.throws(() => store.write(input), { status: 400 });
  }
  const over = Buffer.alloc(2 * 1024 * 1024 + 1).toString('base64');
  assert.throws(() => store.write(over), { status: 413 });
  assert.ok(MAX_IMAGE_REQUEST > over.length);
});
