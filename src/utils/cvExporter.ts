import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  TabStopPosition,
  TabStopType,
  TextRun,
} from 'docx';
import type { DetectedTemplateProfile, TailorResult } from '../types';

export function sectionsToPlainText(result: TailorResult): string {
  if (result.preservedRawText.trim()) {
    return result.preservedRawText.trim();
  }
  const lines: string[] = [];
  const { headerBlock, sections } = result;
  if (headerBlock.fullName) lines.push(headerBlock.fullName);
  if (headerBlock.headline) lines.push(headerBlock.headline);
  if (headerBlock.contactLine) lines.push(headerBlock.contactLine);
  lines.push('');

  for (const sec of sections) {
    lines.push(sec.heading.toUpperCase());
    for (const entry of sec.entries) {
      const headingLine = [entry.title, entry.subtitle ? `— ${entry.subtitle}` : '', entry.meta ? `(${entry.meta})` : '']
        .filter(Boolean)
        .join(' ');
      if (headingLine) lines.push(headingLine);
      if (entry.paragraphText) lines.push(entry.paragraphText);
      for (const b of entry.bullets) {
        lines.push(`- ${b}`);
      }
    }
    if (sec.table && sec.table.rows.length > 0) {
      if (sec.table.headers.length > 0) {
        lines.push(sec.table.headers.join(' | '));
      }
      for (const row of sec.table.rows) {
        lines.push(row.join(' | '));
      }
      if (sec.table.footnote) lines.push(sec.table.footnote);
    }
    lines.push('');
  }
  return lines.join('\n').trim();
}

export function downloadTextFile(
  content: string,
  fileName: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function cleanHex(hex: string | undefined, fallback: string): string {
  const cleaned = (hex ?? '').replace('#', '').trim();
  return /^[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned.toUpperCase() : fallback;
}

export async function downloadReplicaDocx(
  result: TailorResult,
  template: DetectedTemplateProfile,
  baseName = 'Tailored_CV'
): Promise<void> {
  const primaryHex = cleanHex(template.primaryColorHex, '111827');
  const accentHex = cleanHex(template.accentColorHex, '0F766E');
  const font = template.fontFamily === 'serif' ? 'Georgia' : template.fontFamily === 'mono' ? 'Consolas' : 'Calibri';
  const headerAlign =
    template.headerStyle === 'centered' ? AlignmentType.CENTER : AlignmentType.LEFT;

  const children: Paragraph[] = [];

  if (result.headerBlock.fullName) {
    children.push(
      new Paragraph({
        alignment: headerAlign,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: result.headerBlock.fullName,
            bold: true,
            size: 32,
            font,
            color: primaryHex,
          }),
        ],
      })
    );
  }

  if (result.headerBlock.headline) {
    children.push(
      new Paragraph({
        alignment: headerAlign,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: result.headerBlock.headline,
            bold: true,
            size: 21,
            font,
            color: accentHex,
          }),
        ],
      })
    );
  }

  if (result.headerBlock.contactLine) {
    children.push(
      new Paragraph({
        alignment: headerAlign,
        spacing: { after: 140 },
        children: [
          new TextRun({
            text: result.headerBlock.contactLine,
            size: 19,
            font,
            color: '4B5563',
          }),
        ],
      })
    );
  }

  for (const sec of result.sections) {
    children.push(
      new Paragraph({
        spacing: { before: 190, after: 70 },
        border:
          template.dividerStyle === 'uppercase_clean'
            ? undefined
            : {
                bottom: {
                  color: template.dividerStyle === 'thick_accent' ? accentHex : primaryHex,
                  space: 2,
                  style: BorderStyle.SINGLE,
                  size: template.dividerStyle === 'thick_accent' ? 12 : 6,
                },
              },
        children: [
          new TextRun({
            text: sec.heading.toUpperCase(),
            bold: true,
            size: 21,
            font,
            color: primaryHex,
          }),
        ],
      })
    );

    for (const entry of sec.entries) {
      if (entry.title || entry.subtitle || entry.meta) {
        children.push(
          new Paragraph({
            spacing: { before: 80, after: 25 },
            tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
            children: [
              ...(entry.title
                ? [
                    new TextRun({
                      text: entry.title,
                      bold: true,
                      size: 20,
                      font,
                      color: '111827',
                    }),
                  ]
                : []),
              ...(entry.subtitle
                ? [
                    new TextRun({
                      text: `${entry.title ? ' — ' : ''}${entry.subtitle}`,
                      size: 20,
                      font,
                      color: '374151',
                    }),
                  ]
                : []),
              ...(entry.meta
                ? [
                    new TextRun({
                      text: `\t${entry.meta}`,
                      italics: true,
                      size: 18,
                      font,
                      color: '4B5563',
                    }),
                  ]
                : []),
            ],
          })
        );
      }

      if (entry.paragraphText) {
        children.push(
          new Paragraph({
            spacing: { before: 20, after: 50 },
            children: [
              new TextRun({
                text: entry.paragraphText,
                size: 20,
                font,
                color: '1F2937',
              }),
            ],
          })
        );
      }

      for (const bullet of entry.bullets) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { before: 25, after: 35 },
            children: [
              new TextRun({
                text: bullet,
                size: 20,
                font,
                color: '1F2937',
              }),
            ],
          })
        );
      }
    }

    if (sec.table && sec.table.rows.length > 0) {
      if (sec.table.headers.length > 0) {
        children.push(
          new Paragraph({
            spacing: { before: 40, after: 25 },
            children: [
              new TextRun({
                text: sec.table.headers.join('  |  '),
                bold: true,
                size: 18,
                font,
                color: primaryHex,
              }),
            ],
          })
        );
      }
      for (const row of sec.table.rows) {
        children.push(
          new Paragraph({
            spacing: { before: 20, after: 20 },
            children: [
              new TextRun({
                text: row.join('  |  '),
                size: 18,
                font,
                color: '1F2937',
              }),
            ],
          })
        );
      }
      if (sec.table.footnote) {
        children.push(
          new Paragraph({
            spacing: { before: 20, after: 40 },
            children: [
              new TextRun({
                text: sec.table.footnote,
                italics: true,
                size: 17,
                font,
                color: '4B5563',
              }),
            ],
          })
        );
      }
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: { margin: { top: 720, right: 720, bottom: 720, left: 720 } },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeName = baseName.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '') || 'Chameleon_CV';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
