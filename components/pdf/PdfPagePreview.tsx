"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  blob: Blob;
  page: number;
};

let _pdfjs: any = null;

async function getPdfJs() {
  if (_pdfjs) return _pdfjs;
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  _pdfjs = pdfjsLib;
  return pdfjsLib;
}

export default function PdfPagePreview({ blob, page }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<string>("Renderizando…");

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        setStatus("Renderizando…");
        const pdfjsLib = await getPdfJs();
        const data = await blob.arrayBuffer();

        const pdf = await pdfjsLib.getDocument({ data }).promise;
        const p = await pdf.getPage(page);

        const viewport = p.getViewport({ scale: 1.4 });
        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        const renderTask = p.render({ canvasContext: ctx, viewport });
        await renderTask.promise;

        if (!cancelled) setStatus("OK");
      } catch (e: any) {
        if (!cancelled)
          setStatus(`Erro ao renderizar: ${e?.message ?? "desconhecido"}`);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [blob, page]);

  return (
    <div className="space-y-2">
      <div className="text-xs text-muted-foreground">{status}</div>
      <div className="w-full overflow-auto rounded-md border bg-background">
        <canvas ref={canvasRef} className="block" />
      </div>
    </div>
  );
}
