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
 *
 * 防卡死（2026-12-30）：线上部署曾缺语言数据文件，识别卡在“正在打开 PDF…”
 * 3 分半钟无任何反馈。现在每一步都有超时 + 阶段进度 + 取消检查，
 * 启动前先预检语言数据，缺文件立刻报明白的错，不许无限等。
 */

/** 加载识别组件超时；每页识别超时；整个识别过程总超时；语言数据预检超时；关闭组件超时。 */
const WORKER_LOAD_TIMEOUT_MS = 90_000;
const PAGE_RECOGNIZE_TIMEOUT_MS = 180_000;
const TOTAL_TIMEOUT_MS = 12 * 60_000;
const LANGDATA_CHECK_TIMEOUT_MS = 10_000;
const WORKER_TERMINATE_TIMEOUT_MS = 10_000;
const PDF_OPEN_TIMEOUT_MS = 120_000;

/** 识别进度阶段：加载识别组件 → 打开 PDF → 逐页识别。 */
export type PdfProgressStage = 'loading-worker' | 'opening-pdf' | 'recognizing';
export type PdfProgressCallback = (stage: PdfProgressStage, done: number, total: number) => void;

/** 取消检查：调用方传一个返回 true 表示“用户点了取消”的函数，每步之间都会查。 */
export type ShouldCancel = () => boolean;

type WorkerInstance = Awaited<ReturnType<typeof createWorker>>;

/** 给一个 promise 加超时；超时或取消检查命中时抛错。isAborted 每 500ms 查一次。 */
function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
  isAborted?: () => boolean,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        reject(new Error(message));
      }
    }, ms);
    const iv: ReturnType<typeof setInterval> | undefined = isAborted
      ? setInterval(() => {
          if (!done && isAborted()) {
            done = true;
            clearTimeout(timer);
            clearInterval(iv);
            reject(new Error('已取消'));
          }
        }, 500)
      : undefined;
    promise.then(
      (v) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          if (iv) clearInterval(iv);
          resolve(v);
        }
      },
      (e) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          if (iv) clearInterval(iv);
          reject(e);
        }
      },
    );
  });
}

function throwIfCancelled(shouldCancel?: ShouldCancel): void {
  if (shouldCancel?.()) throw new Error('已取消');
}

/**
 * 预检语言数据文件在不在：HEAD 请求 /tessdata/<语言>.traineddata.gz，
 * 拿不到、或返回的是 HTML（部署里缺文件时 SPA 回退会返回应用外壳），都算缺失。
 */
async function checkLangData(): Promise<void> {
  const missing: string[] = [];
  for (const lang of ['eng', 'chi_sim']) {
    try {
      const res = await fetch(`/tessdata/${lang}.traineddata.gz`, {
        method: 'HEAD',
        signal: AbortSignal.timeout(LANGDATA_CHECK_TIMEOUT_MS),
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || ct.includes('text/html')) missing.push(lang);
    } catch {
      missing.push(lang);
    }
  }
  if (missing.length) {
    throw new Error(`语言数据文件缺失（${missing.join('、')}），请检查部署`);
  }
}

/** 关闭识别组件：加超时、吞错，收尾绝不能再把界面挂住。 */
async function terminateWorker(worker: WorkerInstance): Promise<void> {
  try {
    await withTimeout(worker.terminate(), WORKER_TERMINATE_TIMEOUT_MS, '关闭识别组件超时');
  } catch {
    // 收尾失败不影响识别结果，忽略。
  }
}

/** 把 PDF 每页渲染成图再 OCR，返回每页文字。 */
export async function recognizePdf(
  file: File,
  onProgress: PdfProgressCallback,
  shouldCancel?: ShouldCancel,
): Promise<OcrPage[]> {
  onProgress('loading-worker', 0, 0);
  // 先确认语言数据在部署里，否则 createWorker 会在里面卡死或报含糊的错。
  await checkLangData();
  throwIfCancelled(shouldCancel);

  onProgress('opening-pdf', 0, 0);
  const buf = await file.arrayBuffer();
  const pdf = await withTimeout(
    pdfjsLib.getDocument({ data: buf }).promise,
    PDF_OPEN_TIMEOUT_MS,
    '打开 PDF 超时（120 秒），请刷新页面后重试一次；如果每次都这样，可能是网络较慢或文件有问题，也可以改用 Excel 导入。',
    () => shouldCancel?.() ?? false,
  );
  throwIfCancelled(shouldCancel);

  const worker = await withTimeout(
    createWorker('eng+chi_sim', OEM.DEFAULT, { langPath: '/tessdata', gzip: true }),
    WORKER_LOAD_TIMEOUT_MS,
    '加载识别组件超时（90 秒），请检查网络后重试',
    () => shouldCancel?.() ?? false,
  );
  const pages: OcrPage[] = [];
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      throwIfCancelled(shouldCancel);
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 300 / 72 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('画布不可用');
      await page.render({ canvas, viewport }).promise;
      const { data } = await withTimeout(
        worker.recognize(canvas.toDataURL('image/png')),
        PAGE_RECOGNIZE_TIMEOUT_MS,
        `识别第 ${i} 页超时（180 秒）`,
        () => shouldCancel?.() ?? false,
      );
      pages.push({ page: i, text: data.text });
      onProgress('recognizing', i, pdf.numPages);
    }
  } finally {
    await terminateWorker(worker);
  }
  return pages;
}

/** 识别整份 PDF 并按单证切分、解析字段。sellerName 是设置里的公司名，用来认买方。 */
export async function recognizePdfDocs(
  file: File,
  sellerName: string,
  onProgress: PdfProgressCallback,
  shouldCancel?: ShouldCancel,
): Promise<OcrDoc[]> {
  // 总超时触发后，后台仍在跑的 recognizePdf 也要立刻停，别再往界面写进度。
  let timedOut = false;
  const combinedCancel: ShouldCancel = () => timedOut || (shouldCancel?.() ?? false);
  try {
    const pages = await withTimeout(
      recognizePdf(file, onProgress, combinedCancel),
      TOTAL_TIMEOUT_MS,
      '识别超时：整个识别已超过 12 分钟',
      combinedCancel,
    );
    return parseOcrDocs(pages, sellerName);
  } catch (e) {
    timedOut = true;
    throw e;
  }
}
