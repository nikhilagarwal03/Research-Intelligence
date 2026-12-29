import { Injectable } from '@nestjs/common';
import { ParsedSegment } from './document-parser.service';

export interface TextChunkDraft {
  chunkOrder: number;
  text: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  charStart: number;
  charEnd: number;
  tokenCount: number;
}

export interface ChunkingOptions {
  maxChars?: number;
  overlapChars?: number;
}

@Injectable()
export class ChunkerService {
  estimateTokens(text: string): number {
    return Math.max(1, Math.ceil(text.length / 4));
  }

  chunkSegments(segments: ParsedSegment[], options: ChunkingOptions = {}): TextChunkDraft[] {
    const maxChars = options.maxChars ?? 1000;
    const overlapChars = Math.min(options.overlapChars ?? 150, Math.floor(maxChars / 2));

    const drafts: TextChunkDraft[] = [];
    let globalOffset = 0;
    let chunkOrder = 0;

    for (const segment of segments) {
      const text = segment.text.trim();
      if (!text) continue;

      if (text.length <= maxChars) {
        drafts.push({
          chunkOrder,
          text,
          pageNumber: segment.pageNumber,
          sectionTitle: segment.sectionTitle,
          charStart: globalOffset,
          charEnd: globalOffset + text.length,
          tokenCount: this.estimateTokens(text),
        });
        chunkOrder += 1;
        globalOffset += text.length + 2;
        continue;
      }

      let start = 0;
      while (start < text.length) {
        let end = Math.min(start + maxChars, text.length);

        if (end < text.length) {
          const boundary = this.findSplitBoundary(text, start, end);
          if (boundary > start + Math.floor(maxChars * 0.4)) {
            end = boundary;
          }
        }

        const slice = text.slice(start, end).trim();
        if (slice.length > 0) {
          drafts.push({
            chunkOrder,
            text: slice,
            pageNumber: segment.pageNumber,
            sectionTitle: segment.sectionTitle,
            charStart: globalOffset + start,
            charEnd: globalOffset + end,
            tokenCount: this.estimateTokens(slice),
          });
          chunkOrder += 1;
        }

        if (end >= text.length) {
          break;
        }

        start = Math.max(start + 1, end - overlapChars);
      }

      globalOffset += text.length + 2;
    }

    return drafts;
  }

  private findSplitBoundary(text: string, start: number, end: number): number {
    const window = text.slice(start, end);
    const paragraphBreak = window.lastIndexOf('\n\n');
    if (paragraphBreak !== -1) return start + paragraphBreak;

    const sentenceBreak = Math.max(
      window.lastIndexOf('. '),
      window.lastIndexOf('? '),
      window.lastIndexOf('! '),
    );
    if (sentenceBreak !== -1) return start + sentenceBreak + 1;

    const spaceBreak = window.lastIndexOf(' ');
    if (spaceBreak !== -1) return start + spaceBreak;

    return end;
  }
}
