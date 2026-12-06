// The sizes the photo screens state and the server enforces. Kept free of sharp
// so the client screens can import them (lessons learned, L41).

// The server refuses anything larger. The browser shrinks a phone photo below
// this before sending it, so the host's request size limit is not reached
// (serverActions.bodySizeLimit in next.config.ts).
export const maxUploadBytes = 4 * 1024 * 1024;

// A thumbnail is about 30 KB: the lists send many of them.
export const maxThumbnailBytes = 32 * 1024;

// A full photo is at most 200 KB (docs/DECISIONS.md, 032).
export const maxFullBytes = 200 * 1024;

export const acceptedImageFormats = ["jpeg", "png", "webp", "avif"] as const;
