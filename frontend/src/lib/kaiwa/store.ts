import { toPrune, type StoredSession } from "@/lib/kaiwa/session";

/** Hội thoại lưu trong IndexedDB của trình duyệt này. Không gửi đi đâu. Mọi hàm báo lỗi khi trình duyệt chặn lưu trữ. */
const DB_NAME = "nihonmukae-kaiwa";
const STORE = "sessions";

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" }).createIndex("owner", "owner");
    req.onsuccess = () => {
      const db = req.result;
      const forget = () => {
        opening = null;
      };
      // Tab khác cần nâng cấp database: nhường, lần sau mở lại
      db.onversionchange = () => {
        db.close();
        forget();
      };
      db.onclose = forget;
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    opening = null;
    throw err;
  });
  return opening;
}

/** Chạy một transaction, xong khi dữ liệu đã được ghi. */
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

/** Mới nhất trước. */
export async function listStored(owner: string): Promise<StoredSession[]> {
  const list = (await run<StoredSession[]>("readonly", (s) => s.index("owner").getAll(owner))) ?? [];
  return list.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function putStored(session: StoredSession): Promise<void> {
  await run("readwrite", (s) => void s.put(session));
}

/** Chỉ đổi khi buổi vẫn còn, để không làm sống lại buổi vừa bị xoá ở tab khác. */
export async function markSaved(id: string): Promise<void> {
  await run("readwrite", (s) => {
    const req = s.get(id) as IDBRequest<StoredSession | undefined>;
    req.onsuccess = () => {
      if (req.result) s.put({ ...req.result, status: "saved" });
    };
  });
}

export async function removeStored(ids: string[]): Promise<void> {
  if (ids.length) await run("readwrite", (s) => ids.forEach((id) => s.delete(id)));
}

export async function pruneStored(owner: string, keepOpen: string[]): Promise<void> {
  const ids = toPrune(await listStored(owner));
  await removeStored(ids.filter((id) => !keepOpen.includes(id)));
}

const lockName = (id: string) => `kaiwa:${id}`;

/** Giữ khoá trong lúc đang chat, để tab khác không coi buổi này là bỏ dở. Trả hàm nhả khoá. */
export function holdSession(id: string): () => void {
  let release = () => {};
  const done = new Promise<void>((resolve) => {
    release = resolve;
  });
  navigator.locks?.request(lockName(id), () => done).catch(() => {});
  return release;
}

/** Các buổi đang mở ở tab nào đó. Trình duyệt không hỗ trợ thì coi như không có. */
export async function openSessionIds(): Promise<string[]> {
  try {
    const { held = [] } = await navigator.locks.query();
    return held.map((l) => l.name ?? "").filter((n) => n.startsWith("kaiwa:")).map((n) => n.slice(6));
  } catch {
    return [];
  }
}
