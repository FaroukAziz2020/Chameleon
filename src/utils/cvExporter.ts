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
import type { TailoredCvData } from '../types';

export function cvToMarkdown(cv: TailoredCvData): string {
  const lines: string[] = [];
  lines.push(`# ${cv.fullName}`);
  if (cv.headline) lines.push(`**${cv.headline}**`);
  if (cv.contactLine) lines.push(cv.contactLine);
  lines.push('');

  if (cv.summary) {
    lines.push('## Professional Summary');
    lines.push(cv.summary);
    lines.push('');
  }

  if (cv.skillGroups.length > 0) {
    lines.push('## Core Skills');
    for (const group of cv.skillGroups) {
      lines.push(`- **${group.category}:** ${group.skills.join(', ')}`);
    }
    lines.push('');
  }

  if (cv.experience.length > 0) {
    lines.push('## Experience');
    for (const exp of cv.experience) {
      const meta = [exp.location, exp.dates].filter(Boolean).join(' | ');
      lines.push(`### ${exp.role} — ${exp.company}${meta ? ` (${meta})` : ''}`);
      for (const bullet of exp.bullets) {
        lines.push(`- ${bullet}`);
      }
      lines.push('');
    }
  }

  if (cv.projects.length > 0) {
    lines.push('## Selected Projects');
    for (const proj of cv.projects) {
      const meta = [proj.subtitle, proj.dates].filter(Boolean).join(' | ');
      lines.push(`### ${proj.name}${meta ? ` — ${meta}` : ''}`);
      for (const bullet of proj.bullets) {
        lines.push(`- ${bullet}`);
      }
      lines.push('');
    }
  }

  if (cv.education.length > 0) {
    lines.push('## Education');
    for (const edu of cv.education) {
      const meta = [edu.location, edu.dates].filter(Boolean).join(' | ');
      lines.push(`- **${edu.degree}**, ${edu.institution}${meta ? ` (${meta})` : ''}`);
      for (const detail of edu.details) {
        lines.push(`  - ${detail}`);
      }
    }
    lines.push('');
  }

  if (cv.certifications.length > 0) {
    lines.push('## Certifications & Awards');
    for (const cert of cv.certifications) {
      lines.push(`- ${cert}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

export function cvToPlainText(cv: TailoredCvData): string {
  return cvToMarkdown(cv)
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1');
}

export function downloadTextFile(content: string, fileName: string, mimeType = 'text/plain;charset=utf-8'): void {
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

function sectionHeader(title: string): Paragraph {
  return new Paragraph({
    spacing: { before: 200, after: 80 },
    border: {
      bottom: {
        color: '1F2937',
        space: 2,
        style: BorderStyle.SINGLE,
        size: 6,
      },
    },
    children: [
      new TextRun({
        text: title.toUpperCase(),
        bold: true,
        size: 21,
        font: 'Calibri',
        color: '111827',
      }),
    ],
  });
}

function bulletParagraph(text: string): Paragraph {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { before: 30, after: 40 },
    children: [
      new TextRun({
        text,
        size: 20,
        font: 'Calibri',
        color: '1F2937',
      }),
    ],
  });
}

export async function downloadDocx(cv: TailoredCvData, baseName = 'Tailored_CV'): Promise<void> {
  const children: Paragraph[] = [];

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: cv.fullName,
          bold: true,
          size: 32,
          font: 'Calibri',
          color: '0F172A',
        }),
      ],
    })
  );

  if (cv.headline) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: cv.headline,
            bold: true,
            size: 21,
            font: 'Calibri',
            color: '0F766E',
          }),
        ],
      })
    );
  }

  if (cv.contactLine) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 140 },
        children: [
          new TextRun({
            text: cv.contactLine,
            size: 19,
            font: 'Calibri',
            color: '4B5563',
          }),
        ],
      })
    );
  }

  if (cv.summary) {
    children.push(sectionHeader('Professional Summary'));
    children.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: cv.summary,
            size: 20,
            font: 'Calibri',
            color: '1F2937',
          }),
        ],
      })
    );
  }

  if (cv.skillGroups.length > 0) {
    children.push(sectionHeader('Core Skills'));
    for (const group of cv.skillGroups) {
      children.push(
        new Paragraph({
          spacing: { before: 20, after: 40 },
          children: [
            new TextRun({
              text: `${group.category}: `,
              bold: true,
              size: 20,
              font: 'Calibri',
              color: '111827',
            }),
            new TextRun({
              text: group.skills.join(', '),
              size: 20,
              font: 'Calibri',
              color: '1F2937',
            }),
          ],
        })
      );
    }
  }

  if (cv.experience.length > 0) {
    children.push(sectionHeader('Experience'));
    for (const exp of cv.experience) {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 20 },
          tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
          children: [
            new TextRun({
              text: exp.role,
              bold: true,
              size: 21,
              font: 'Calibri',
              color: '111827',
            }),
            new TextRun({
              text: ` — ${exp.company}`,
              size: 21,
              font: 'Calibri',
              color: '374151',
            }),
            new TextRun({
              text: `\t${[exp.location, exp.dates].filter(Boolean).join(' | ')}`,
              italics: true,
              size: 19,
              font: 'Calibri',
              color: '4B5563',
            }),
          ],
        })
      );
      for (const bullet of exp.bullets) {
        children.push(bulletParagraph(bullet));
      }
    }
  }

  if (cv.projects.length > 0) {
    children.push(sectionHeader('Projects'));
    for (const proj of cv.projects) {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 20 },
          tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
          children: [
            new TextRun({
              text: proj.name,
              bold: true,
              size: 21,
              font: 'Calibri',
              color: '111827',
            }),
            ...(proj.subtitle
              ? [
                  new TextRun({
                    text: ` — ${proj.subtitle}`,
                    size: 20,
                    font: 'Calibri',
                    color: '374151',
                  }),
                ]
              : []),
            ...(proj.dates
              ? [
                  new TextRun({
                    text: `\t${proj.dates}`,
                    italics: true,
                    size: 19,
                    font: 'Calibri',
                    color: '4B5563',
                  }),
                ]
              : []),
          ],
        })
      );
      for (const bullet of proj.bullets) {
        children.push(bulletParagraph(bullet));
      }
    }
  }

  if (cv.education.length > 0) {
    children.push(sectionHeader('Education'));
    for (const edu of cv.education) {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 20 },
          tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX }],
          children: [
            new TextRun({
              text: edu.degree,
              bold: true,
              size: 20,
              font: 'Calibri',
              color: '111827',
            }),
            new TextRun({
              text: `, ${edu.institution}`,
              size: 20,
              font: 'Calibri',
              color: '374151',
            }),
            new TextRun({
              text: `\t${[edu.location, edu.dates].filter(Boolean).join(' | ')}`,
              italics: true,
              size: 19,
              font: 'Calibri',
              color: '4B5563',
            }),
          ],
        })
      );
      for (const d of edu.details) {
        children.push(bulletParagraph(d));
      }
    }
  }

  if (cv.certifications.length > 0) {
    children.push(sectionHeader('Certifications & Awards'));
    for (const cert of cv.certifications) {
      children.push(bulletParagraph(cert));
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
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
