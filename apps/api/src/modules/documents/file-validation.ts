import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { SupportedFileType } from '@research-intelligence/shared';
import * as path from 'path';

export interface ValidatedUploadFile {
  fileType: SupportedFileType;
  mimeType: string;
  safeOriginalName: string;
  defaultTitle: string;
}

const EXTENSION_MAP: Record<string, { fileType: SupportedFileType; canonicalMime: string }> = {
  '.pdf': { fileType: SupportedFileType.PDF, canonicalMime: 'application/pdf' },
  '.docx': {
    fileType: SupportedFileType.DOCX,
    canonicalMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  '.md': { fileType: SupportedFileType.MARKDOWN, canonicalMime: 'text/markdown' },
  '.markdown': { fileType: SupportedFileType.MARKDOWN, canonicalMime: 'text/markdown' },
  '.txt': { fileType: SupportedFileType.TXT, canonicalMime: 'text/plain' },
};

export function sanitizeFileName(fileName: string): string {
  const baseName = path.basename(fileName).replace(/[^\w.\- ]+/g, '_').trim();
  return baseName.length > 0 ? baseName.slice(0, 180) : 'document';
}

export function validateUploadedFile(
  file: Express.Multer.File | undefined,
  maxBytes: number,
): ValidatedUploadFile {
  if (!file) {
    throw new BadRequestException('A document file is required');
  }

  if (file.size <= 0 || file.buffer.byteLength <= 0) {
    throw new BadRequestException('Uploaded file is empty');
  }

  if (file.size > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new PayloadTooLargeException(`File exceeds maximum allowed size of ${maxMb} MB`);
  }

  const ext = path.extname(file.originalname).toLowerCase();
  const mapped = EXTENSION_MAP[ext];
  if (!mapped) {
    throw new BadRequestException(
      'Unsupported file format. Allowed formats: PDF, DOCX, Markdown (.md), TXT',
    );
  }

  validateMagicBytes(mapped.fileType, file.buffer);

  const safeOriginalName = sanitizeFileName(file.originalname);
  const parsed = path.parse(safeOriginalName);
  const defaultTitle = parsed.name || 'Untitled Document';

  return {
    fileType: mapped.fileType,
    mimeType: mapped.canonicalMime,
    safeOriginalName,
    defaultTitle,
  };
}

function validateMagicBytes(fileType: SupportedFileType, buffer: Buffer): void {
  if (fileType === SupportedFileType.PDF) {
    const header = buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      throw new BadRequestException('Invalid PDF file signature');
    }
    return;
  }

  if (fileType === SupportedFileType.DOCX) {
    const isZip =
      buffer.byteLength >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
    if (!isZip) {
      throw new BadRequestException('Invalid DOCX file signature');
    }
    return;
  }

  // Markdown and TXT must not contain null bytes (binary content)
  if (buffer.includes(0x00)) {
    throw new BadRequestException('Text or Markdown file appears to contain binary data');
  }
}
