// The sizes the photo screens state and the server enforces. Kept free of sharp
// so the client screens can import them (lessons learned, L41).

// The server refuses anything larger. The browser shrinks a phone photo below
// 3.5 MiB before sending it. This stays below serverActions.bodySizeLimit
// ("4mb"), which counts the whole multipart body: a file near 4 MiB would be
// cut off before this check and the admin would get the generic failure
// instead of the French message (next.config.ts).
export const maxUploadBytes = 3.75 * 1024 * 1024;

// A thumbnail is about 30 KB: the lists send many of them.
export const maxThumbnailBytes = 32 * 1024;

// A full photo is at most 200 KB (docs/DECISIONS.md, 032).
export const maxFullBytes = 200 * 1024;

export const acceptedImageFormats = ["jpeg", "png", "webp", "avif"] as const;
