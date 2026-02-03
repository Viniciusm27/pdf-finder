export type IndexedRow =
  | { kind: "pdf"; docId: string; docName: string; page: number; text: string }
  | {
      kind: "sheet";
      docId: string;
      docName: string;
      sheetName: string;
      row: number;
      col: string; // "A", "B", "C"...
      text: string;
    };

export type SearchHit =
  | {
      kind: "pdf";
      docId: string;
      docName: string;
      page: number;
      snippet: string;
    }
  | {
      kind: "sheet";
      docId: string;
      docName: string;
      sheetName: string;
      row: number;
      col: string;
      snippet: string;
    };

const index: IndexedRow[] = [];

export function resetIndex() {
  index.length = 0;
}

export function loadAllRows(rows: IndexedRow[]) {
  resetIndex();
  index.push(...rows);
}

export function addPdfToIndex(
  docId: string,
  docName: string,
  pages: { page: number; text: string }[],
) {
  for (const p of pages) {
    index.push({ kind: "pdf", docId, docName, page: p.page, text: p.text });
  }
}

export function addSheetToIndex(
  docId: string,
  docName: string,
  cells: { sheetName: string; row: number; col: string; text: string }[],
) {
  for (const c of cells) {
    index.push({
      kind: "sheet",
      docId,
      docName,
      sheetName: c.sheetName,
      row: c.row,
      col: c.col,
      text: c.text,
    });
  }
}

export function removeDocFromIndex(docId: string) {
  for (let i = index.length - 1; i >= 0; i--) {
    if (index[i].docId === docId) index.splice(i, 1);
  }
}

function makeSnippet(text: string, q: string) {
  const lower = text.toLowerCase();
  const qi = lower.indexOf(q.toLowerCase());
  if (qi === -1) return "";

  const start = Math.max(0, qi - 60);
  const end = Math.min(text.length, qi + q.length + 60);
  return (
    (start > 0 ? "…" : "") +
    text.slice(start, end) +
    (end < text.length ? "…" : "")
  );
}

export function searchIndex(query: string, limit = 50): SearchHit[] {
  const q = query.trim();
  if (!q) return [];

  const hits: SearchHit[] = [];

  for (const row of index) {
    if (row.text.toLowerCase().includes(q.toLowerCase())) {
      if (row.kind === "pdf") {
        hits.push({
          kind: "pdf",
          docId: row.docId,
          docName: row.docName,
          page: row.page,
          snippet: makeSnippet(row.text, q),
        });
      } else {
        hits.push({
          kind: "sheet",
          docId: row.docId,
          docName: row.docName,
          sheetName: row.sheetName,
          row: row.row,
          col: row.col,
          snippet: makeSnippet(row.text, q),
        });
      }

      if (hits.length >= limit) break;
    }
  }

  return hits;
}
