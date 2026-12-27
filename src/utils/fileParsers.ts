import mammoth from 'mammoth';
import type { UploadedAttachment } from '../types';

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
    return {
      id,
      name: file.name,
      mimeType: 'application/pdf',
      sizeBytes: file.size,
      kind: 'pdf',
      base64: arrayBufferToBase64(buffer),
    };
  }

  if (
    ext === 'docx' ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const buffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    const textContent = result.value.trim();
    if (!textContent) {
      throw new Error(`Could not extract readable text from ${file.name}. Try saving as PDF or pasting the text.`);
    }
    return {
      id,
      name: file.name,
      mimeType: 'text/plain',
      sizeBytes: file.size,
      kind: 'docx',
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
    ['txt', 'md', 'markdown', 'tex', 'json', 'csv'].includes(ext)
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
    `Unsupported file type (${file.name}). Upload PDF, DOCX, TXT, MD, or an image (PNG/JPG/WEBP).`
  );
}
