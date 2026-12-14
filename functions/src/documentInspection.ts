/**
 * Pure document inspection heuristics (no Firebase or Node imports), shared
 * by the Storage scanner and unit tests.
 *
 * Storage rules already cap size and declared type; this checks what the file
 * actually is: magic bytes must match the declared content type, and PDFs may
 * not carry executable content.
 */

export interface ScanVerdict {
  ok: boolean;
  reason?: string;
}

function startsWith(buf: Uint8Array, bytes: number[]): boolean {
  if (buf.length < bytes.length) return false;
  return bytes.every((b, i) => buf[i] === b);
}

function ascii(buf: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...Array.from(buf.subarray(start, end)));
}

/** True when the bytes really are what the browser claimed. */
export function signatureMatches(buf: Uint8Array, contentType: string): boolean {
  if (contentType === 'application/pdf') return ascii(buf, 0, 5) === '%PDF-';
  if (contentType === 'image/jpeg' || contentType === 'image/jpg') return startsWith(buf, [0xff, 0xd8, 0xff]);
  if (contentType === 'image/png') return startsWith(buf, [0x89, 0x50, 0x4e, 0x47]);
  if (contentType === 'image/webp') return ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WEBP';
  return false;
}

/** PDF active-content markers that have no business in an ID scan or report. */
export const PDF_ACTIVE_MARKERS: RegExp[] = [
  /\/JavaScript\b/,
  /\/JS\b/,
  /\/Launch\b/,
  /\/EmbeddedFile\b/,
  /\/RichMedia\b/,
];

export function inspectDocument(buf: Uint8Array, contentType: string): ScanVerdict {
  if (buf.length === 0) return { ok: false, reason: 'empty file' };
  if (!signatureMatches(buf, contentType)) {
    return { ok: false, reason: `content is not a real ${contentType || 'document'}` };
  }
  if (contentType === 'application/pdf') {
    // latin1 keeps byte offsets stable for the marker search.
    const text = Array.from(buf, (b) => String.fromCharCode(b)).join('');
    for (const marker of PDF_ACTIVE_MARKERS) {
      if (marker.test(text)) return { ok: false, reason: `PDF contains active content (${marker.source})` };
    }
  }
  return { ok: true };
}
