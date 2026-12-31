export type DeferredMediaSelection = {
  file: File;
  previewUrl: string;
};

export function createDeferredMediaSelection(
  file: File,
  createUrl: (file: File) => string = (value) => URL.createObjectURL(value),
): DeferredMediaSelection {
  return { file, previewUrl: createUrl(file) };
}

export function releaseDeferredMediaSelection(
  selection: DeferredMediaSelection | null,
  revokeUrl: (url: string) => void = (value) => URL.revokeObjectURL(value),
): void {
  if (selection) revokeUrl(selection.previewUrl);
}
