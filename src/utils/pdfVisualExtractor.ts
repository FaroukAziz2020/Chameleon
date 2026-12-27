import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfVisualExtraction {
  profilePhotoDataUrl?: string;
  headerLogoDataUrl?: string;
  isEuropassPdf: boolean;
}

type Matrix6 = [number, number, number, number, number, number];

function multiplyMatrix(m1: Matrix6, m2: Matrix6): Matrix6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrix(m: Matrix6, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

interface ImageBoxPx {
  x: number;
  y: number;
  w: number;
  h: number;
  area: number;
}

function cropCanvasRegion(
  source: HTMLCanvasElement,
  box: ImageBoxPx,
  padPx = 0
): string | undefined {
  const sx = Math.max(0, Math.floor(box.x - padPx));
  const sy = Math.max(0, Math.floor(box.y - padPx));
  const sw = Math.min(source.width - sx, Math.ceil(box.w + padPx * 2));
  const sh = Math.min(source.height - sy, Math.ceil(box.h + padPx * 2));
  if (sw < 24 || sh < 24) return undefined;

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext('2d');
  if (!ctx) return undefined;
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  return out.toDataURL('image/png');
}

/**
 * Inspects page 1 of an uploaded PDF locally in the browser to:
 * 1. Detect official Europass CVs.
 * 2. Extract the candidate's exact profile photo (if present) via PDF operator CTM math.
 */
export async function extractPdfVisuals(arrayBuffer: ArrayBuffer): Promise<PdfVisualExtraction> {
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer.slice(0)),
      useSystemFonts: true,
    });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);

    // 1. Detect Europass via text markers on page 1
    const textContent = await page.getTextContent();
    const pageText = textContent.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .toLowerCase();

    const isEuropassPdf =
      pageText.includes('europass') ||
      (pageText.includes('mother tongue') && pageText.includes('spoken interaction')) ||
      (pageText.includes('level in eqf') && pageText.includes('education and training'));

    // 2. Render page 1 to an offscreen high-DPI canvas
    const scale = 2.2;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      await loadingTask.destroy();
      return { isEuropassPdf };
    }

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    // 3. Walk PDF operator list to find exact image boxes on page 1
    const opList = await page.getOperatorList();
    const OPS = pdfjsLib.OPS;
    const stack: Matrix6[] = [];
    let ctm: Matrix6 = [1, 0, 0, 1, 0, 0];
    const imageBoxes: ImageBoxPx[] = [];

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i];

      if (fn === OPS.save) {
        stack.push([...ctm]);
      } else if (fn === OPS.restore) {
        ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        ctm = multiplyMatrix(ctm, [
          Number(args[0]),
          Number(args[1]),
          Number(args[2]),
          Number(args[3]),
          Number(args[4]),
          Number(args[5]),
        ]);
      } else if (
        fn === OPS.paintImageXObject ||
        fn === OPS.paintInlineImageXObject ||
        fn === OPS.paintImageXObjectRepeat
      ) {
        const corners = [
          applyMatrix(ctm, 0, 0),
          applyMatrix(ctm, 1, 0),
          applyMatrix(ctm, 0, 1),
          applyMatrix(ctm, 1, 1),
        ].map(([px, py]) => viewport.convertToViewportPoint(px, py));

        const xs = corners.map((c) => c[0]);
        const ys = corners.map((c) => c[1]);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        const w = maxX - minX;
        const h = maxY - minY;

        if (w > 24 && h > 24 && w < viewport.width * 0.85 && h < viewport.height * 0.85) {
          imageBoxes.push({ x: minX, y: minY, w, h, area: w * h });
        }
      }
    }

    // Identify profile photo: square/portrait image in top 40% of page
    const photoCandidates = imageBoxes.filter((b) => {
      const ratio = b.w / b.h;
      const inTopArea = b.y < viewport.height * 0.38;
      const sensibleSize =
        b.w >= viewport.width * 0.08 &&
        b.w <= viewport.width * 0.34 &&
        b.h >= viewport.height * 0.055 &&
        b.h <= viewport.height * 0.28;
      return inTopArea && sensibleSize && ratio >= 0.55 && ratio <= 1.5;
    });

    photoCandidates.sort((a, b) => b.area - a.area);
    const bestPhoto = photoCandidates[0];
    const profilePhotoDataUrl = bestPhoto ? cropCanvasRegion(canvas, bestPhoto, 2) : undefined;

    // For Europass PDFs, also capture the top-right EU flag + Europass badge band if present
    let headerLogoDataUrl: string | undefined;
    if (isEuropassPdf) {
      // Top-right 30% width, top 7.5% height holds the Europass logo cleanly
      const logoBox: ImageBoxPx = {
        x: viewport.width * 0.68,
        y: viewport.height * 0.008,
        w: viewport.width * 0.30,
        h: viewport.height * 0.06,
        area: 1,
      };
      headerLogoDataUrl = cropCanvasRegion(canvas, logoBox, 0);
    }

    await loadingTask.destroy();
    return {
      profilePhotoDataUrl,
      headerLogoDataUrl,
      isEuropassPdf,
    };
  } catch (err) {
    console.warn('[Chameleon] PDF visual extraction skipped:', err);
    return { isEuropassPdf: false };
  }
}
