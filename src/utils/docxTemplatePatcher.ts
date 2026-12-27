import JSZip from 'jszip';
import mammoth from 'mammoth';
import type { DocxParagraphItem } from '../types';

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

function getParagraphText(pEl: Element): string {
  const tNodes = pEl.getElementsByTagNameNS(WORD_NS, 't');
  let combined = '';
  for (let i = 0; i < tNodes.length; i++) {
    combined += tNodes[i].textContent ?? '';
  }
  return combined;
}

export async function extractDocxParagraphs(arrayBuffer: ArrayBuffer): Promise<DocxParagraphItem[]> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Invalid .docx file: missing word/document.xml');
  }
  const xmlText = await docXmlFile.async('string');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
  const pNodes = xmlDoc.getElementsByTagNameNS(WORD_NS, 'p');

  const items: DocxParagraphItem[] = [];
  for (let i = 0; i < pNodes.length; i++) {
    const text = getParagraphText(pNodes[i]).trim();
    if (text.length > 0) {
      items.push({ index: i, text });
    }
  }
  return items;
}

function replaceParagraphTextPreservingStyle(pEl: Element, newText: string, xmlDoc: Document): void {
  const tNodes = Array.from(pEl.getElementsByTagNameNS(WORD_NS, 't'));
  if (tNodes.length === 0) {
    const rEl = xmlDoc.createElementNS(WORD_NS, 'w:r');
    const tEl = xmlDoc.createElementNS(WORD_NS, 'w:t');
    tEl.setAttributeNS(XML_NS, 'xml:space', 'preserve');
    tEl.textContent = newText;
    rEl.appendChild(tEl);
    pEl.appendChild(rEl);
    return;
  }

  // Keep the first text run's exact formatting (<w:rPr> font, size, color, bold/italic)
  // and clear subsequent text nodes in this paragraph so styles, bullets, tables, and borders remain 100% intact.
  tNodes[0].setAttributeNS(XML_NS, 'xml:space', 'preserve');
  tNodes[0].textContent = newText;
  for (let i = 1; i < tNodes.length; i++) {
    tNodes[i].textContent = '';
  }
}

export async function patchDocxInPlace(
  originalBuffer: ArrayBuffer,
  replacements: Array<{ paragraphIndex: number; newText: string }>
): Promise<{ blob: Blob; previewHtml: string; appliedCount: number }> {
  const zip = await JSZip.loadAsync(originalBuffer);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Invalid .docx archive: missing word/document.xml');
  }

  const xmlText = await docXmlFile.async('string');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
  const pNodes = xmlDoc.getElementsByTagNameNS(WORD_NS, 'p');

  let appliedCount = 0;
  for (const rep of replacements) {
    const target = pNodes[rep.paragraphIndex];
    if (!target) continue;
    const cleaned = rep.newText.trim();
    if (!cleaned) continue;
    replaceParagraphTextPreservingStyle(target, cleaned, xmlDoc);
    appliedCount += 1;
  }

  const serializer = new XMLSerializer();
  const updatedXml = serializer.serializeToString(xmlDoc);
  zip.file('word/document.xml', updatedXml);

  const patchedArrayBuffer = await zip.generateAsync({ type: 'arraybuffer' });
  const blob = new Blob([patchedArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });

  let previewHtml = '';
  try {
    const htmlRes = await mammoth.convertToHtml({ arrayBuffer: patchedArrayBuffer });
    previewHtml = htmlRes.value;
  } catch {
    previewHtml = '';
  }

  return { blob, previewHtml, appliedCount };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
