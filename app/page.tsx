"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

import type { LibraryItem } from "@/lib/types";

import { extractPdfPages } from "@/lib/extract/pdf";
import { extractSheetCells } from "@/lib/extract/sheet";

import {
  addPdfToIndex,
  addSheetToIndex,
  loadAllRows,
  removeDocFromIndex,
  searchIndex,
  type SearchHit,
  type IndexedRow,
} from "@/lib/index";

import {
  loadAllDocs,
  loadAllIndexRows,
  saveDoc,
  saveIndexRows,
  deleteDoc,
  deleteIndexRowsForDoc,
  getDocById,
  clearAll,
} from "@/lib/storage";

import InstallPwaButton from "@/components/pwa/InstallPwaButton";
import PdfPagePreview from "@/components/pdf/PdfPagePreview";
import { exportLibraryZip, importLibraryZip } from "@/lib/backup";

type GroupedResult = {
  docId: string;
  docName: string;
  kind: "pdf" | "sheet";
  pdfPages?: number[];
  sheetCells?: Record<string, string[]>;
  snippets: string[];
};

function uniq<T>(arr: T[]) {
  return Array.from(new Set(arr));
}

function sortPages(pages: number[]) {
  return [...pages].sort((a, b) => a - b);
}

function groupHits(hits: SearchHit[]): GroupedResult[] {
  const map = new Map<string, GroupedResult>();

  for (const h of hits) {
    const key = `${h.docId}`;
    const existing = map.get(key);

    if (!existing) {
      if (h.kind === "pdf") {
        map.set(key, {
          docId: h.docId,
          docName: h.docName,
          kind: "pdf",
          pdfPages: [h.page],
          snippets: [h.snippet],
        });
      } else {
        const cellRef = `${h.col}${h.row}`;
        map.set(key, {
          docId: h.docId,
          docName: h.docName,
          kind: "sheet",
          sheetCells: { [h.sheetName]: [cellRef] },
          snippets: [h.snippet],
        });
      }
      continue;
    }

    if (h.kind === "pdf") {
      existing.kind = "pdf";
      existing.pdfPages = existing.pdfPages ?? [];
      existing.pdfPages.push(h.page);
      existing.snippets.push(h.snippet);
    } else {
      existing.kind = "sheet";
      existing.sheetCells = existing.sheetCells ?? {};
      const cellRef = `${h.col}${h.row}`;
      existing.sheetCells[h.sheetName] = existing.sheetCells[h.sheetName] ?? [];
      existing.sheetCells[h.sheetName].push(cellRef);
      existing.snippets.push(h.snippet);
    }
  }

  const grouped = Array.from(map.values()).map((g) => ({
    ...g,
    pdfPages: g.pdfPages ? sortPages(uniq(g.pdfPages)) : undefined,
    sheetCells: g.sheetCells
      ? Object.fromEntries(
          Object.entries(g.sheetCells).map(([s, cells]) => [
            s,
            uniq(cells).sort(),
          ]),
        )
      : undefined,
    snippets: uniq(g.snippets).slice(0, 3),
  }));

  grouped.sort((a, b) => a.docName.localeCompare(b.docName));
  return grouped;
}

export default function Page() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  const [items, setItems] = useState<LibraryItem[]>([]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"buscar" | "biblioteca">("buscar");

  // Modal PDF details
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailDocName, setDetailDocName] = useState<string>("");
  const [detailFoundPages, setDetailFoundPages] = useState<number[]>([]);
  const [detailBlob, setDetailBlob] = useState<Blob | null>(null);
  const [pageInput, setPageInput] = useState<string>("1");
  const [previewPage, setPreviewPage] = useState<number | null>(null);
  const [detailStatus, setDetailStatus] = useState<string>("");

  // Backup UX
  const [busyBackup, setBusyBackup] = useState(false);
  const [importReplace, setImportReplace] = useState(true);
  const [backupMsg, setBackupMsg] = useState<string>("");

  const grouped = useMemo(() => groupHits(hits), [hits]);

  async function reloadFromDb() {
    const docs = await loadAllDocs();
    const rows = await loadAllIndexRows();
    loadAllRows(rows as any);

    const uiItems: LibraryItem[] = docs.map((d: any) => ({
      id: d.id,
      name: d.name,
      type: d.type,
      status: "pronto",
      message: "Carregado do navegador ✅",
    }));
    setItems(uiItems);
  }

  useEffect(() => {
    (async () => {
      try {
        await reloadFromDb();
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  function isPdf(name: string) {
    return name.toLowerCase().endsWith(".pdf");
  }
  function isSheet(name: string) {
    const n = name.toLowerCase();
    return n.endsWith(".xlsx") || n.endsWith(".xls") || n.endsWith(".csv");
  }

  async function handleFiles(files: FileList | null) {
    if (!files) return;

    const newItems: LibraryItem[] = Array.from(files).map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      type: isPdf(file.name) ? "pdf" : "sheet",
      status: "processando",
      message: "Lendo arquivo...",
    }));

    setItems((prev) => [...newItems, ...prev]);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const item = newItems[i];

      try {
        if (isPdf(file.name)) {
          const pages = await extractPdfPages(file);

          addPdfToIndex(item.id, item.name, pages);

          await saveDoc({
            id: item.id,
            name: item.name,
            type: "pdf",
            createdAt: Date.now(),
            blob: file,
          });

          await saveIndexRows(
            pages.map((p) => ({
              kind: "pdf" as const,
              docId: item.id,
              docName: item.name,
              page: p.page,
              text: p.text,
            })),
          );

          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? {
                    ...it,
                    status: "pronto",
                    pages: pages.length,
                    message: `PDF salvo + indexado — ${pages.length} páginas`,
                  }
                : it,
            ),
          );
        } else if (isSheet(file.name)) {
          const cells = await extractSheetCells(file);

          addSheetToIndex(item.id, item.name, cells);

          await saveDoc({
            id: item.id,
            name: item.name,
            type: "sheet",
            createdAt: Date.now(),
            blob: file,
          });

          await saveIndexRows(
            cells.map((c) => ({
              kind: "sheet" as const,
              docId: item.id,
              docName: item.name,
              sheetName: c.sheetName,
              row: c.row,
              col: c.col,
              text: c.text,
            })),
          );

          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? {
                    ...it,
                    status: "pronto",
                    message: `Planilha salva + indexada — ${cells.length} células`,
                  }
                : it,
            ),
          );
        } else {
          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? { ...it, status: "erro", message: "Tipo não suportado" }
                : it,
            ),
          );
        }
      } catch (e: any) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? { ...it, status: "erro", message: e?.message ?? "Erro" }
              : it,
          ),
        );
      }
    }
  }

  async function removeItem(id: string) {
    removeDocFromIndex(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
    setHits((prev) => prev.filter((h) => h.docId !== id));

    await deleteDoc(id);
    await deleteIndexRowsForDoc(id);
  }

  function doSearch() {
    setHits(searchIndex(query, 200));
    setActiveTab("buscar");
  }

  const stats = useMemo(() => {
    const pdfCount = items.filter((i) => i.type === "pdf").length;
    const sheetCount = items.filter((i) => i.type === "sheet").length;
    return { pdfCount, sheetCount, total: items.length };
  }, [items]);

  async function openPdfDetails(
    docId: string,
    docName: string,
    foundPages: number[],
  ) {
    setDetailOpen(true);
    setDetailDocName(docName);
    setDetailFoundPages(foundPages);
    setDetailBlob(null);
    setPreviewPage(null);
    setDetailStatus("Carregando PDF…");
    setPageInput(foundPages[0] ? String(foundPages[0]) : "1");

    try {
      const doc = await getDocById(docId);
      if (!doc?.blob) {
        setDetailStatus("Não encontrei o arquivo salvo no navegador.");
        return;
      }
      setDetailBlob(doc.blob);
      setDetailStatus("Pronto ✅");
    } catch (e: any) {
      setDetailStatus(`Erro ao carregar: ${e?.message ?? "desconhecido"}`);
    }
  }

  function parsePageInput(): number | null {
    const n = Number(String(pageInput).trim());
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.floor(n);
  }

  function openInNewTabAtPage(page: number) {
    if (!detailBlob) return;
    const url = URL.createObjectURL(detailBlob);
    window.open(`${url}#page=${page}`, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function onExport() {
    try {
      setBusyBackup(true);
      setBackupMsg("Gerando backup (.zip)…");
      await exportLibraryZip();
      setBackupMsg("Backup exportado ✅");
    } catch (e: any) {
      setBackupMsg(`Erro ao exportar: ${e?.message ?? "desconhecido"}`);
    } finally {
      setBusyBackup(false);
      setTimeout(() => setBackupMsg(""), 6000);
    }
  }

  async function onImport(file: File | null) {
    if (!file) return;

    try {
      setBusyBackup(true);
      setBackupMsg("Importando backup…");

      await importLibraryZip(file, { replace: importReplace });

      // recarrega UI + índice
      await reloadFromDb();

      setBackupMsg("Importação concluída ✅");
      setActiveTab("biblioteca");
    } catch (e: any) {
      setBackupMsg(`Erro ao importar: ${e?.message ?? "desconhecido"}`);
    } finally {
      setBusyBackup(false);
      if (importRef.current) importRef.current.value = "";
      setTimeout(() => setBackupMsg(""), 8000);
    }
  }

  async function onClearAll() {
    const ok = window.confirm(
      "Tem certeza que deseja apagar toda a biblioteca deste navegador?",
    );
    if (!ok) return;
    await clearAll();
    await reloadFromDb();
    setHits([]);
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/30 p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight">
              Biblioteca Inteligente
            </h1>
            <p className="text-sm text-muted-foreground">
              Backup e restauração com .zip — perfeito para levar do PC para o
              celular.
            </p>
            <div className="flex gap-2 pt-1">
              <Badge variant="secondary">{stats.total} arquivos</Badge>
              <Badge variant="secondary">{stats.pdfCount} PDFs</Badge>
              <Badge variant="secondary">{stats.sheetCount} planilhas</Badge>
              <Badge variant="outline">sem servidor</Badge>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <InstallPwaButton />
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".pdf,.xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <Button
              onClick={() => inputRef.current?.click()}
              disabled={loading}
              className="shadow-sm"
            >
              + Adicionar arquivos
            </Button>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_360px]">
          {/* Coluna principal */}
          <div className="space-y-6">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle>Pesquisar</CardTitle>
                <CardDescription>
                  Digite um item/código e veja em quais arquivos aparece.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col gap-3 md:flex-row">
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder='Ex.: "Alicate1234"'
                    onKeyDown={(e) => {
                      if (e.key === "Enter") doSearch();
                    }}
                  />
                  <Button
                    onClick={doSearch}
                    disabled={!query.trim()}
                    className="md:w-40"
                  >
                    Buscar
                  </Button>
                </div>

                <Tabs
                  value={activeTab}
                  onValueChange={(v) => setActiveTab(v as any)}
                >
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="buscar">Resultados</TabsTrigger>
                    <TabsTrigger value="biblioteca">Biblioteca</TabsTrigger>
                  </TabsList>

                  <TabsContent value="buscar" className="mt-4">
                    <div className="text-sm text-muted-foreground mb-3">
                      {grouped.length} arquivo(s) com ocorrência
                    </div>

                    <div className="space-y-3">
                      {grouped.length === 0 ? (
                        <div className="rounded-md border p-4 text-sm text-muted-foreground">
                          Nenhum resultado. Adicione arquivos e faça uma busca.
                        </div>
                      ) : (
                        grouped.map((g) => (
                          <Card key={g.docId} className="shadow-sm">
                            <CardContent className="p-4 space-y-2">
                              <div className="flex items-start justify-between gap-4">
                                <div>
                                  <div className="font-medium">{g.docName}</div>
                                  <div className="mt-1 flex flex-wrap gap-2">
                                    <Badge
                                      variant={
                                        g.kind === "pdf"
                                          ? "default"
                                          : "secondary"
                                      }
                                    >
                                      {g.kind === "pdf" ? "PDF" : "Planilha"}
                                    </Badge>
                                    {g.kind === "pdf" && g.pdfPages ? (
                                      <Badge variant="outline">
                                        Páginas: {g.pdfPages.join(", ")}
                                      </Badge>
                                    ) : null}
                                  </div>
                                </div>

                                {g.kind === "pdf" && g.pdfPages ? (
                                  <Button
                                    variant="outline"
                                    onClick={() =>
                                      openPdfDetails(
                                        g.docId,
                                        g.docName,
                                        g.pdfPages ?? [],
                                      )
                                    }
                                  >
                                    Detalhes
                                  </Button>
                                ) : null}
                              </div>

                              {g.kind === "sheet" && g.sheetCells ? (
                                <div className="rounded-md border bg-muted/20 p-3 text-sm">
                                  {Object.entries(g.sheetCells).map(
                                    ([sheet, cells]) => (
                                      <div
                                        key={sheet}
                                        className="flex flex-col md:flex-row md:items-center md:justify-between gap-1 py-1"
                                      >
                                        <div className="font-medium">
                                          {sheet}
                                        </div>
                                        <div className="text-muted-foreground">
                                          {cells.join(", ")}
                                        </div>
                                      </div>
                                    ),
                                  )}
                                </div>
                              ) : null}

                              {g.snippets.length > 0 ? (
                                <div className="text-sm text-muted-foreground space-y-2 pt-1">
                                  {g.snippets.map((s, idx) => (
                                    <div
                                      key={idx}
                                      className="rounded-md border bg-background p-2"
                                    >
                                      {s}
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                            </CardContent>
                          </Card>
                        ))
                      )}
                    </div>
                  </TabsContent>

                  <TabsContent value="biblioteca" className="mt-4">
                    <div className="text-sm text-muted-foreground mb-3">
                      {items.length} arquivo(s) na biblioteca
                    </div>

                    <div className="space-y-3">
                      {loading ? (
                        <div className="rounded-md border p-4 text-sm text-muted-foreground">
                          Carregando…
                        </div>
                      ) : items.length === 0 ? (
                        <div className="rounded-md border p-4 text-sm text-muted-foreground">
                          Nenhum arquivo ainda. Clique em “Adicionar arquivos”.
                        </div>
                      ) : (
                        items.map((item) => (
                          <Card key={item.id} className="shadow-sm">
                            <CardContent className="p-4 flex items-start justify-between gap-4">
                              <div className="space-y-1">
                                <div className="font-medium">{item.name}</div>
                                <div className="flex flex-wrap gap-2">
                                  <Badge
                                    variant={
                                      item.type === "pdf"
                                        ? "default"
                                        : "secondary"
                                    }
                                  >
                                    {item.type === "pdf" ? "PDF" : "Planilha"}
                                  </Badge>
                                  <Badge variant="outline">{item.status}</Badge>
                                </div>
                                <div className="text-sm text-muted-foreground">
                                  {item.message}
                                </div>
                              </div>

                              <Button
                                variant="outline"
                                onClick={() => removeItem(item.id)}
                              >
                                Remover
                              </Button>
                            </CardContent>
                          </Card>
                        ))
                      )}
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle>Backup</CardTitle>
                <CardDescription>
                  Exportar/Importar biblioteca (.zip)
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-3">
                <Button
                  onClick={onExport}
                  disabled={busyBackup}
                  className="w-full"
                >
                  Exportar biblioteca (.zip)
                </Button>

                <input
                  ref={importRef}
                  type="file"
                  accept=".zip"
                  className="hidden"
                  onChange={(e) => onImport(e.target.files?.[0] ?? null)}
                />

                <Button
                  variant="outline"
                  onClick={() => importRef.current?.click()}
                  disabled={busyBackup}
                  className="w-full"
                >
                  Importar biblioteca (.zip)
                </Button>

                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={importReplace}
                    onChange={(e) => setImportReplace(e.target.checked)}
                  />
                  Substituir tudo ao importar (recomendado)
                </label>

                {backupMsg ? (
                  <div className="text-xs text-muted-foreground">
                    {backupMsg}
                  </div>
                ) : null}

                <div className="pt-2">
                  <Button
                    variant="destructive"
                    onClick={onClearAll}
                    disabled={busyBackup}
                    className="w-full"
                  >
                    Apagar biblioteca deste navegador
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle>Dica</CardTitle>
                <CardDescription>Levar para o celular</CardDescription>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground space-y-2">
                <div>• Exporte o .zip no PC.</div>
                <div>• Envie para o celular (WhatsApp/Drive).</div>
                <div>• Abra o site no celular e importe o .zip.</div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Modal PDF */}
        <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
          <DialogContent className="max-w-5xl">
            <DialogHeader>
              <DialogTitle>Detalhe do PDF</DialogTitle>
              <DialogDescription>
                {detailDocName || "—"} • Abra na página que você quiser
                (opcional)
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="text-sm text-muted-foreground">
                  {detailStatus || "—"}
                  {detailFoundPages.length > 0 ? (
                    <>
                      {" "}
                      • Ocorrências em páginas:{" "}
                      <span className="font-medium">
                        {detailFoundPages.join(", ")}
                      </span>
                    </>
                  ) : null}
                </div>

                <div className="flex flex-col gap-2 md:flex-row md:items-center">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">
                      Ir para página
                    </span>
                    <Input
                      value={pageInput}
                      onChange={(e) => setPageInput(e.target.value)}
                      className="w-28"
                      inputMode="numeric"
                      placeholder="Ex.: 12"
                    />
                  </div>

                  <Button
                    variant="outline"
                    disabled={!detailBlob || !parsePageInput()}
                    onClick={() => {
                      const p = parsePageInput();
                      if (!p) return;
                      setPreviewPage(p);
                    }}
                  >
                    Ver aqui
                  </Button>

                  <Button
                    disabled={!detailBlob || !parsePageInput()}
                    onClick={() => {
                      const p = parsePageInput();
                      if (!p) return;
                      openInNewTabAtPage(p);
                    }}
                  >
                    Abrir em nova aba
                  </Button>
                </div>
              </div>

              {detailBlob && previewPage ? (
                <PdfPagePreview blob={detailBlob} page={previewPage} />
              ) : (
                <div className="rounded-md border p-4 text-sm text-muted-foreground">
                  Dica: digite uma página e clique em{" "}
                  <span className="font-medium">Ver aqui</span>.
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
