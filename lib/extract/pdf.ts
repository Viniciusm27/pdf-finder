let _pdfjs: any = null;

async function getPdfJs() {
  if (_pdfjs) return _pdfjs;

  // Carrega somente no browser (evita DOMMatrix no SSR/Node)
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");

  // Worker local (vamos garantir no próximo passo)
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  _pdfjs = pdfjsLib;
  return pdfjsLib;
}

export async function extractPdfPages(file: File) {
  if (typeof window === "undefined") {
    throw new Error("PDF extraction must run in the browser");
  }

  const pdfjsLib = await getPdfJs();

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

  const pages: { page: number; text: string }[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();

    const text = content.items
      .map((item: any) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    if (text) pages.push({ page: i, text });
  }

  return pages;
}
