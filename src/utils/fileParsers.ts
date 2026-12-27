import mammoth from 'mammoth';
import type { UploadedAttachment } from '../types';
import { extractDocxParagraphs } from './docxTemplatePatcher';
import { extractPdfVisuals } from './pdfVisualExtractor';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function parseUploadedFile(file: File): Promise<UploadedAttachment> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (file.type === 'application/pdf' || ext === 'pdf') {
    const buffer = await file.arrayBuffer();
    const visuals = await extractPdfVisuals(buffer);
    return {
      id,
      name: file.name,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      kind: 'pdf',
      base64: arrayBufferToBase64(buffer),
      profilePhotoDataUrl: visuals.profilePhotoDataUrl,
      headerLogoDataUrl: visuals.headerLogoDataUrl,
      isEuropassPdf: visuals.isEuropassPdf,
    };
  }

  if (
    ext === 'docx' ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const buffer = await file.arrayBuffer();
    // Keep a clean clone of the binary .docx so we can patch word/document.xml in-place later
    const clonedBuffer = buffer.slice(0);
    const [mammothResult, docxParagraphs] = await Promise.all([
      mammoth.extractRawText({ arrayBuffer: buffer }),
      extractDocxParagraphs(clonedBuffer),
    ]);
    const textContent = mammothResult.value.trim();
    if (!textContent && docxParagraphs.length === 0) {
      throw new Error(
        `Could not extract readable text from ${file.name}. Try saving as PDF or pasting the text.`
      );
    }
    return {
      id,
      name: file.name,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: file.size,
      kind: 'docx',
      textContent: textContent || docxParagraphs.map((p) => p.text).join('\n'),
      docxArrayBuffer: clonedBuffer,
      docxParagraphs,
    };
  }

  if (ext === 'tex') {
    const textContent = (await file.text()).trim();
    if (!textContent) {
      throw new Error(`${file.name} appears to be empty.`);
    }
    return {
      id,
      name: file.name,
      mimeType: 'text/x-tex',
      sizeBytes: file.size,
      kind: 'latex',
      textContent,
    };
  }

  if (file.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    const buffer = await file.arrayBuffer();
    const mimeType =
      file.type ||
      (ext === 'png'
        ? 'image/png'
        : ext === 'webp'
          ? 'image/webp'
          : 'image/jpeg');
    return {
      id,
      name: file.name,
      mimeType,
      sizeBytes: file.size,
      kind: 'image',
      base64: arrayBufferToBase64(buffer),
    };
  }

  if (
    file.type.startsWith('text/') ||
    ['txt', 'md', 'markdown', 'json', 'csv'].includes(ext)
  ) {
    const textContent = (await file.text()).trim();
    if (!textContent) {
      throw new Error(`${file.name} appears to be empty.`);
    }
    return {
      id,
      name: file.name,
      mimeType: 'text/plain',
      sizeBytes: file.size,
      kind: 'text',
      textContent,
    };
  }

  throw new Error(
    `Unsupported file type (${file.name}). Upload DOCX, PDF, TEX, TXT, MD, or an image (PNG/JPG/WEBP).`
  );
}
