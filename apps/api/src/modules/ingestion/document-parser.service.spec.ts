import { SupportedFileType } from '@research-intelligence/shared';
import { DocumentParserService } from './document-parser.service';

describe('DocumentParserService', () => {
  const parser = new DocumentParserService();

  it('parses markdown and preserves section headings', async () => {
    const md = '# Introduction\nFirst paragraph.\n\n## Methods\nSecond paragraph.';
    const result = await parser.parse(SupportedFileType.MARKDOWN, Buffer.from(md));

    expect(result.segments).toHaveLength(2);
    expect(result.segments[0].sectionTitle).toBe('Introduction');
    expect(result.segments[1].sectionTitle).toBe('Methods');
    expect(result.fullText).toContain('First paragraph.');
  });

  it('parses and cleans TXT content', async () => {
    const txt = 'Line one.\r\n\r\n\r\nLine   two.\u0000';
    const result = await parser.parse(SupportedFileType.TXT, Buffer.from(txt));

    expect(result.fullText).toBe('Line one.\n\nLine two.');
    expect(result.segments).toHaveLength(1);
  });

  it('throws on empty TXT files', async () => {
    await expect(
      parser.parse(SupportedFileType.TXT, Buffer.from('   \n  ')),
    ).rejects.toThrow('TXT file contains no readable text.');
  });

  it('rejects corrupted PDF and DOCX payloads', async () => {
    await expect(
      parser.parse(SupportedFileType.PDF, Buffer.from('%PDF-corrupted-body')),
    ).rejects.toThrow();

    await expect(
      parser.parse(SupportedFileType.DOCX, Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff])),
    ).rejects.toThrow();
  });
});
