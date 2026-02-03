import * as XLSX from "xlsx";

export type SheetCell = {
  sheetName: string;
  row: number; // 1-based
  col: string; // "A", "B", ...
  text: string;
};

function colLetter(colIndexZeroBased: number) {
  let n = colIndexZeroBased + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export async function extractSheetCells(file: File): Promise<SheetCell[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });

  const out: SheetCell[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 }) as any[][];

    rows.forEach((cols, rIdx) => {
      (cols ?? []).forEach((v, cIdx) => {
        const text = (v === null || v === undefined ? "" : String(v))
          .replace(/\s+/g, " ")
          .trim();

        if (!text) return;

        out.push({
          sheetName,
          row: rIdx + 1,
          col: colLetter(cIdx),
          text,
        });
      });
    });
  }

  return out;
}
