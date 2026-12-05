import { randomUUID } from 'expo-crypto';
import initSqlJs, { type Database as SqlDatabase, type SqlValue } from 'sql.js';
import assets from './clientAssets.json';
import { createStore, type Database } from './store';
import { attachSync } from './syncRuntime';

const filename = 'spotr.db';
const storeName = 'sqlite';
const wasm = require('sql.js/dist/sql-wasm.wasm') as string;
let opening: ReturnType<typeof openWebStore> | undefined;

function openIndexedDB() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('spotr-workout', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readSnapshot(storage: IDBDatabase) {
  return new Promise<Uint8Array | undefined>((resolve, reject) => {
    const request = storage.transaction(storeName).objectStore(storeName).get(filename);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function writeSnapshot(storage: IDBDatabase, bytes: Uint8Array) {
  return new Promise<void>((resolve, reject) => {
    const transaction = storage.transaction(storeName, 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.objectStore(storeName).put(bytes, filename);
  });
}

function all<T>(db: SqlDatabase, sql: string, params: SqlValue[]): T[] {
  const statement = db.prepare(sql, params);
  try {
    const rows: T[] = [];
    while (statement.step()) rows.push(statement.getAsObject() as T);
    return rows;
  } finally {
    statement.free();
  }
}

async function openWebStore() {
  const [sqlite, storage] = await Promise.all([initSqlJs({ locateFile: () => wasm }), openIndexedDB()]);
  return navigator.locks.request('spotr-sqlite', async () => {
    let db = new sqlite.Database(await readSnapshot(storage));
    db.run('PRAGMA foreign_keys = ON');
    let initializing = true;
    let inTransaction = false;
    const adapter: Database = {
      async execAsync(sql) { db.run(sql); },
      async getFirstAsync<T>(sql: string, params: Parameters<Database['getFirstAsync']>[1]) {
        return (await adapter.getAllAsync<T>(sql, params))[0] ?? null;
      },
      async getAllAsync<T>(sql: string, params: SqlValue[]) {
        if (initializing || inTransaction) return all<T>(db, sql, params);
        return navigator.locks.request('spotr-sqlite', async () => {
          await reload();
          return all<T>(db, sql, params);
        });
      },
      async runAsync(sql, params) { db.run(sql, params); },
      async withTransactionAsync(task) {
        if (initializing) return transact(task);
        return navigator.locks.request('spotr-sqlite', async () => {
          await reload();
          await transact(task);
        });
      },
    };

    async function reload() {
      const stored = await readSnapshot(storage);
      db.close();
      db = new sqlite.Database(stored);
      db.run('PRAGMA foreign_keys = ON');
    }

    async function persist() {
      const bytes = db.export();
      db.run('PRAGMA foreign_keys = ON');
      await writeSnapshot(storage, bytes);
    }

    async function transact(task: () => Promise<void>) {
      db.run('BEGIN');
      inTransaction = true;
      try {
        await task();
        db.run('COMMIT');
      } catch (error) {
        db.run('ROLLBACK');
        throw error;
      } finally {
        inTransaction = false;
      }
      if (!initializing) await persist();
    }

    const repository = await createStore(adapter, assets.migration, randomUUID, () => new Date().toISOString());
    await persist();
    initializing = false;
    const connected = attachSync(repository);
    const start = () => {
      connected.sync.start();
      void connected.sync.syncNow();
    };
    start();
    globalThis.addEventListener('online', start);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') start();
      else connected.sync.stop();
    });
    return connected;
  });
}

export function openStore() {
  return opening ??= openWebStore().catch(error => {
    opening = undefined;
    throw error;
  });
}
