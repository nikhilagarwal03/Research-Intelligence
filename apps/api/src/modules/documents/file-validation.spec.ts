import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { SupportedFileType } from '@research-intelligence/shared';
import { sanitizeFileName, validateUploadedFile } from './file-validation';

function makeMulterFile(overrides: Partial<Express.Multer.File>): Express.Multer.File {
  const buffer = overrides.buffer ?? Buffer.from('%PDF-1.4\n...');
  return {
    fieldname: 'file',
    originalname: 'paper.pdf',
    encoding: '7bit',
    mimetype: 'application/pdf',
    size: buffer.byteLength,
    buffer,
    stream: undefined as unknown as Express.Multer.File['stream'],
    destination: '',
    filename: '',
    path: '',
    ...overrides,
  };
}

describe('file-validation', () => {
  it('accepts valid PDF, DOCX, Markdown, and TXT files', () => {
    const pdf = validateUploadedFile(makeMulterFile({}), 5 * 1024 * 1024);
    expect(pdf.fileType).toBe(SupportedFileType.PDF);

    const docx = validateUploadedFile(
      makeMulterFile({
        originalname: 'notes.docx',
        buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]),
      }),
      5 * 1024 * 1024,
    );
    expect(docx.fileType).toBe(SupportedFileType.DOCX);

    const md = validateUploadedFile(
      makeMulterFile({
        originalname: 'readme.md',
        buffer: Buffer.from('# Heading\nBody'),
      }),
      5 * 1024 * 1024,
    );
    expect(md.fileType).toBe(SupportedFileType.MARKDOWN);

    const txt = validateUploadedFile(
      makeMulterFile({
        originalname: 'summary.txt',
        buffer: Buffer.from('Plain text content'),
      }),
      5 * 1024 * 1024,
    );
    expect(txt.fileType).toBe(SupportedFileType.TXT);
  });

  it('rejects unsupported extensions and invalid signatures', () => {
    expect(() =>
      validateUploadedFile(
        makeMulterFile({ originalname: 'script.exe', buffer: Buffer.from('MZ') }),
        5 * 1024 * 1024,
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      validateUploadedFile(
        makeMulterFile({ originalname: 'fake.pdf', buffer: Buffer.from('not a pdf') }),
        5 * 1024 * 1024,
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects empty and oversized files', () => {
    expect(() =>
      validateUploadedFile(makeMulterFile({ buffer: Buffer.alloc(0), size: 0 }), 1024),
    ).toThrow(BadRequestException);

    expect(() =>
      validateUploadedFile(
        makeMulterFile({
          originalname: 'big.txt',
          buffer: Buffer.alloc(2048, 'a'),
          size: 2048,
        }),
        1024,
      ),
    ).toThrow(PayloadTooLargeException);
  });

  it('sanitizes unsafe file names', () => {
    expect(sanitizeFileName('../../evil/file?.pdf')).toBe('file_.pdf');
  });
});
