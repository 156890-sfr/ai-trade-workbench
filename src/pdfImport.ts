import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker, OEM } from 'tesseract.js';
import { parseOcrDocs, type OcrDoc, type OcrPage } from './pdfParse';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * 识别文书台导出的 PDF（图片型，无文字层，只能靠 OCR）。
 *
 * 实测（2026-12-29，真实导出的单张 + 全套，300 DPI，eng+chi_sim）：
 * 买方、卖方、日期、标题、贸易术语、大写金额都能认出来；单据编号里的 O 常被认成 0，
 * 解析时已纠正；数字合计行不稳，金额走大写金额解析。识别结果必须经过人工确认再入库。
 * 识别在浏览器本地跑；识别字库（eng+chi_sim，约 31MB）随工作台一起装在本地，
 * 识别引擎（worker/core）首次使用需联网从 CDN 加载。
 */

/** 把 PDF 每页渲染成图再 OCR，返回每页文字。 */
export async function recognizePdf(
  file: File,
  onProgress: (done: number, total: number) => void,
): Promise<OcrPage[]> {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const worker = await createWorker('eng+chi_sim', OEM.DEFAULT, {
    langPath: '/tessdata',
    gzip: true,
  });
  const pages: OcrPage[] = [];
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 300 / 72 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('画布不可用');
      await page.render({ canvas, viewport }).promise;
      const { data } = await worker.recognize(canvas.toDataURL('image/png'));
      pages.push({ page: i, text: data.text });
      onProgress(i, pdf.numPages);
    }
  } finally {
    await worker.terminate();
  }
  return pages;
}

/** 识别整份 PDF 并按单证切分、解析字段。sellerName 是设置里的公司名，用来认买方。 */
export async function recognizePdfDocs(
  file: File,
  sellerName: string,
  onProgress: (done: number, total: number) => void,
): Promise<OcrDoc[]> {
  const pages = await recognizePdf(file, onProgress);
  return parseOcrDocs(pages, sellerName);
}
