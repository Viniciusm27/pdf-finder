import {
  clearAll,
  loadAllDocs,
  loadAllIndexRows,
  saveDocsBulk,
  saveIndexRows,
} from "@/lib/storage";

type ManifestDoc = {
  id: string;
  name: string;
  type: "pdf" | "sheet";
  createdAt: number;
  mime: string;
  filePath: string; // dentro do zip
};

type Manifest = {
  version: 1;
  exportedAt: number;
  docs: ManifestDoc[];
};

function safeFileName(name: string) {
  return name.replace(/[\/\\:*?"<>|]+/g, "_").slice(0, 120);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function exportLibraryZip() {
  const JSZip = (await import("jszip")).default;

  const docs = await loadAllDocs();
  const rows = await loadAllIndexRows();

  const zip = new JSZip();

  const manifest: Manifest = {
    version: 1,
    exportedAt: Date.now(),
    docs: [],
  };

  // salva docs como arquivos binários dentro do zip
  for (const d of docs as any[]) {
    const safeName = safeFileName(d.name);
    const ext = safeName.toLowerCase().endsWith(".pdf")
      ? ".pdf"
      : safeName.toLowerCase().endsWith(".csv")
        ? ".csv"
        : safeName.toLowerCase().endsWith(".xls")
          ? ".xls"
          : safeName.toLowerCase().endsWith(".xlsx")
            ? ".xlsx"
            : "";

    const path = `docs/${d.id}__${safeName}${ext && safeName.toLowerCase().endsWith(ext) ? "" : ""}`;
    const buf = await d.blob.arrayBuffer();
    zip.file(path, buf);

    manifest.docs.push({
      id: d.id,
      name: d.name,
      type: d.type,
      createdAt: d.createdAt,
      mime: d.blob.type || "application/octet-stream",
      filePath: path,
    });
  }

  // índice
  zip.file("index.json", JSON.stringify(rows));
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));

  const outBlob = await zip.generateAsync({ type: "blob" });
  const fileName = `biblioteca_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.zip`;
  downloadBlob(outBlob, fileName);
}

export async function importLibraryZip(
  file: File,
  opts?: { replace?: boolean },
) {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(file);

  const manifestFile = zip.file("manifest.json");
  const indexFile = zip.file("index.json");

  if (!manifestFile || !indexFile) {
    throw new Error("ZIP inválido: faltou manifest.json ou index.json");
  }

  const manifestText = await manifestFile.async("string");
  const manifest = JSON.parse(manifestText) as Manifest;

  if (!manifest.version || manifest.version !== 1) {
    throw new Error("Versão de backup não suportada.");
  }

  const indexText = await indexFile.async("string");
  const rows = JSON.parse(indexText);

  // opcional: substituir tudo
  if (opts?.replace) {
    await clearAll();
  }

  // reconstruir docs
  const docsToSave: any[] = [];

  for (const md of manifest.docs) {
    const f = zip.file(md.filePath);
    if (!f) continue;

    const buf = await f.async("arraybuffer");
    const blob = new Blob([buf], {
      type: md.mime || "application/octet-stream",
    });

    docsToSave.push({
      id: md.id,
      name: md.name,
      type: md.type,
      createdAt: md.createdAt,
      blob,
    });
  }

  await saveDocsBulk(docsToSave);
  await saveIndexRows(rows);
}
