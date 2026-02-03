type StoredDoc = {
  id: string;
  name: string;
  type: "pdf" | "sheet";
  createdAt: number;
  blob: Blob;
};

type StoredIndexRow =
  | { kind: "pdf"; docId: string; docName: string; page: number; text: string }
  | {
      kind: "sheet";
      docId: string;
      docName: string;
      sheetName: string;
      row: number;
      col: string;
      text: string;
    };

const DB_NAME = "pdf_finder_db";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;

      if (!db.objectStoreNames.contains("docs")) {
        db.createObjectStore("docs", { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains("index")) {
        db.createObjectStore("index", { autoIncrement: true });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDoc(doc: StoredDoc) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["docs"], "readwrite");
    tx.objectStore("docs").put(doc);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function saveDocsBulk(docs: StoredDoc[]) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["docs"], "readwrite");
    const store = tx.objectStore("docs");
    docs.forEach((d) => store.put(d));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deleteDoc(docId: string) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["docs"], "readwrite");
    tx.objectStore("docs").delete(docId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function getDocById(docId: string): Promise<StoredDoc | null> {
  const db = await openDb();
  const doc = await new Promise<StoredDoc | null>((resolve, reject) => {
    const tx = db.transaction(["docs"], "readonly");
    const req = tx.objectStore("docs").get(docId);
    req.onsuccess = () => resolve((req.result as StoredDoc) ?? null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return doc;
}

export async function loadAllDocs(): Promise<StoredDoc[]> {
  const db = await openDb();
  const docs = await new Promise<StoredDoc[]>((resolve, reject) => {
    const tx = db.transaction(["docs"], "readonly");
    const req = tx.objectStore("docs").getAll();
    req.onsuccess = () => resolve(req.result as StoredDoc[]);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return docs;
}

export async function saveIndexRows(rows: StoredIndexRow[]) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["index"], "readwrite");
    const store = tx.objectStore("index");
    rows.forEach((r) => store.add(r));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadAllIndexRows(): Promise<StoredIndexRow[]> {
  const db = await openDb();
  const rows = await new Promise<StoredIndexRow[]>((resolve, reject) => {
    const tx = db.transaction(["index"], "readonly");
    const req = tx.objectStore("index").getAll();
    req.onsuccess = () => resolve(req.result as StoredIndexRow[]);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return rows;
}

export async function deleteIndexRowsForDoc(docId: string) {
  const all = await loadAllIndexRows();
  const filtered = all.filter((r) => r.docId !== docId);

  const db = await openDb();

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["index"], "readwrite");
    tx.objectStore("index").clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["index"], "readwrite");
    const store = tx.objectStore("index");
    filtered.forEach((r) => store.add(r));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  db.close();
}

export async function clearAll() {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["docs", "index"], "readwrite");
    tx.objectStore("docs").clear();
    tx.objectStore("index").clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
