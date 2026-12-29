import { Injectable } from '@nestjs/common';
import { SupportedFileType } from '@research-intelligence/shared';
import * as mammoth from 'mammoth';
import pdfParse from 'pdf-parse';

export interface ParsedSegment {
  text: string;
  pageNumber: number | null;
  sectionTitle: string | null;
}

export interface ParsedDocumentResult {
  fullText: string;
  segments: ParsedSegment[];
  pageCount: number | null;
  author: string | null;
  metadata: Record<string, unknown>;
}

@Injectable()
export class DocumentParserService {
  cleanText(raw: string): string {
    return raw
      .replace(/\r\n/g, '\n')
      .replace(/\u0000/g, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async parse(fileType: SupportedFileType, buffer: Buffer): Promise<ParsedDocumentResult> {
    switch (fileType) {
      case SupportedFileType.PDF:
        return this.parsePdf(buffer);
      case SupportedFileType.DOCX:
        return this.parseDocx(buffer);
      case SupportedFileType.MARKDOWN:
        return this.parseMarkdown(buffer);
      case SupportedFileType.TXT:
        return this.parseTxt(buffer);
      default:
        throw new Error(`Unsupported file type: ${String(fileType)}`);
    }
  }

  private async parsePdf(buffer: Buffer): Promise<ParsedDocumentResult> {
    const pages: ParsedSegment[] = [];

    const result = await pdfParse(buffer, {
      pagerender: async (pageData: {
        pageIndex: number;
        getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
      }) => {
        const content = await pageData.getTextContent();
        const pageText = this.cleanText(
          content.items.map((item) => item.str ?? '').join(' '),
        );
        pages.push({
          text: pageText,
          pageNumber: pageData.pageIndex + 1,
          sectionTitle: null,
        });
        return pageText;
      },
    });

    const nonEmptyPages = pages.filter((p) => p.text.length > 0);
    const fullText = this.cleanText(nonEmptyPages.map((p) => p.text).join('\n\n'));

    if (fullText.length === 0) {
      throw new Error(
        'No extractable text found in PDF. If this is a scanned PDF, OCR is required and is not yet enabled.',
      );
    }

    const info = (result.info ?? {}) as Record<string, unknown>;
    const author = typeof info.Author === 'string' && info.Author.trim() ? info.Author.trim() : null;

    return {
      fullText,
      segments: nonEmptyPages,
      pageCount: result.numpages || nonEmptyPages.length,
      author,
      metadata: {
        ...info,
        pageCount: result.numpages || nonEmptyPages.length,
      },
    };
  }

  private async parseDocx(buffer: Buffer): Promise<ParsedDocumentResult> {
    const result = await mammoth.extractRawText({ buffer });
    const fullText = this.cleanText(result.value ?? '');

    if (fullText.length === 0) {
      throw new Error('No extractable text found in DOCX file.');
    }

    return {
      fullText,
      segments: [{ text: fullText, pageNumber: null, sectionTitle: null }],
      pageCount: null,
      author: null,
      metadata: {
        messages: result.messages.map((m) => m.message),
      },
    };
  }

  private parseMarkdown(buffer: Buffer): ParsedDocumentResult {
    const raw = buffer.toString('utf8');
    const lines = raw.replace(/\r\n/g, '\n').split('\n');
    const segments: ParsedSegment[] = [];

    let currentSection: string | null = null;
    let currentLines: string[] = [];

    const flush = () => {
      const cleaned = this.cleanText(currentLines.join('\n'));
      if (cleaned.length > 0) {
        segments.push({
          text: cleaned,
          pageNumber: null,
          sectionTitle: currentSection,
        });
      }
      currentLines = [];
    };

    for (const line of lines) {
      const headingMatch = /^(#{1,6})\s+(.+)$/.exec(line.trim());
      if (headingMatch) {
        flush();
        currentSection = headingMatch[2].trim();
        currentLines.push(line);
      } else {
        currentLines.push(line);
      }
    }
    flush();

    const fullText = this.cleanText(raw);
    if (fullText.length === 0) {
      throw new Error('Markdown file contains no readable text.');
    }

    return {
      fullText,
      segments: segments.length > 0 ? segments : [{ text: fullText, pageNumber: null, sectionTitle: null }],
      pageCount: null,
      author: null,
      metadata: {
        sectionCount: segments.length,
      },
    };
  }

  private parseTxt(buffer: Buffer): ParsedDocumentResult {
    const fullText = this.cleanText(buffer.toString('utf8'));
    if (fullText.length === 0) {
      throw new Error('TXT file contains no readable text.');
    }

    return {
      fullText,
      segments: [{ text: fullText, pageNumber: null, sectionTitle: null }],
      pageCount: null,
      author: null,
      metadata: {
        characterCount: fullText.length,
      },
    };
  }
}
