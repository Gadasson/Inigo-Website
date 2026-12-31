import assert from 'node:assert/strict';
import test from 'node:test';
import { submitPublishedEdits } from './publishedEditSubmission';

test('partial failure retains metadata success and retries only failed media', async () => {
  let metadataRequests = 0;
  let uploadRequests = 0;
  let attachRequests = 0;
  const first = await submitPublishedEdits({
    metadataPending: true,
    submitMetadata: async () => { metadataRequests += 1; },
    media: [
      { id: 'cover', submit: async () => { uploadRequests += 1; return false; } },
      { id: 'audio-attach-retry', submit: async () => { attachRequests += 1; return true; } },
    ],
  });
  assert.deepEqual(first, { metadataSucceeded: true, mediaSucceeded: ['audio-attach-retry'], mediaFailed: ['cover'] });
  const retry = await submitPublishedEdits({
    metadataPending: false,
    submitMetadata: async () => { metadataRequests += 1; },
    media: [{ id: 'cover', submit: async () => { uploadRequests += 1; return true; } }],
  });
  assert.deepEqual(retry, { metadataSucceeded: true, mediaSucceeded: ['cover'], mediaFailed: [] });
  assert.equal(metadataRequests, 1);
  assert.equal(uploadRequests, 2);
  assert.equal(attachRequests, 1);
});

test('metadata rejection prevents dependent media submission', async () => {
  let uploads = 0;
  await assert.rejects(submitPublishedEdits({
    metadataPending: true,
    submitMetadata: async () => { throw new Error('backend rejected'); },
    media: [{ id: 'cover', submit: async () => { uploads += 1; return true; } }],
  }));
  assert.equal(uploads, 0);
});
