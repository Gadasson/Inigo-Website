export type PublishedEditSubmissionResult = {
  metadataSucceeded: boolean;
  mediaSucceeded: string[];
  mediaFailed: string[];
};

/** Runs each operation once and keeps successful work out of the retry set. */
export async function submitPublishedEdits(options: {
  metadataPending: boolean;
  submitMetadata: () => Promise<void>;
  media: Array<{ id: string; submit: () => Promise<boolean> }>;
}): Promise<PublishedEditSubmissionResult> {
  let metadataSucceeded = !options.metadataPending;
  if (options.metadataPending) {
    await options.submitMetadata();
    metadataSucceeded = true;
  }
  const mediaSucceeded: string[] = [];
  const mediaFailed: string[] = [];
  for (const item of options.media) {
    try {
      if (await item.submit()) mediaSucceeded.push(item.id);
      else mediaFailed.push(item.id);
    } catch {
      mediaFailed.push(item.id);
    }
  }
  return { metadataSucceeded, mediaSucceeded, mediaFailed };
}
