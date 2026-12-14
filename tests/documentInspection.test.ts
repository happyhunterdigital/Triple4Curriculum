import { describe, expect, it } from 'vitest';
import { inspectDocument, signatureMatches } from '../functions/src/documentInspection';

const bytes = (s: string) => new TextEncoder().encode(s);
const PDF = bytes('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n%%EOF');
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe('document inspection', () => {
  it('accepts a real PDF', () => {
    expect(inspectDocument(PDF, 'application/pdf').ok).toBe(true);
  });

  it('accepts real JPEG and PNG images', () => {
    expect(inspectDocument(JPEG, 'image/jpeg').ok).toBe(true);
    expect(inspectDocument(PNG, 'image/png').ok).toBe(true);
  });

  it('rejects a file whose bytes do not match the declared type', () => {
    const verdict = inspectDocument(PNG, 'application/pdf');
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toMatch(/not a real/);
  });

  it('rejects an image disguised as a PDF', () => {
    expect(signatureMatches(JPEG, 'application/pdf')).toBe(false);
  });

  it('rejects a PDF carrying JavaScript', () => {
    const malicious = bytes('%PDF-1.4\n<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\n%%EOF');
    const verdict = inspectDocument(malicious, 'application/pdf');
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toMatch(/active content/);
  });

  it('rejects a PDF with an embedded file', () => {
    const embedded = bytes('%PDF-1.4\n<< /EmbeddedFile (payload) >>\n%%EOF');
    expect(inspectDocument(embedded, 'application/pdf').ok).toBe(false);
  });

  it('rejects empty files and unknown types', () => {
    expect(inspectDocument(new Uint8Array(), 'application/pdf').ok).toBe(false);
    expect(inspectDocument(PDF, 'text/html').ok).toBe(false);
  });
});
