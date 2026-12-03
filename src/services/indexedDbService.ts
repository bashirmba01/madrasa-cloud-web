/**
 * Tenant-isolated IndexedDB wrapper for School & Madrasa ERP.
 * Keeps `MadrasaErpDB` on primary school.mbasofthub.com/localhost while isolating every other portal domain.
 */
import { openDB, IDBPDatabase } from 'idb';
import { getTenantDomain, getTenantSlug } from '../utils/apiConfig';

const domain = getTenantDomain();
const isPrimary = typeof window === 'undefined' || domain === 'school.mbasofthub.com' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
const DB_NAME = isPrimary ? 'MadrasaErpDB' : `MadrasaErpDB_${getTenantSlug()}`;
const STORE_NAME = 'app_keyval_store';
const DB_VERSION = 1;

class IndexedDbService {
  private dbPromise: Promise<IDBPDatabase>;

  constructor() {
    this.dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      },
    });
  }

  async get<T>(key: string, defaultVal: T): Promise<T> {
    try {
      const db = await this.dbPromise;
      const val = await db.get(STORE_NAME, key);
      return val !== undefined ? (val as T) : defaultVal;
    } catch {
      return defaultVal;
    }
  }

  async set<T>(key: string, val: T): Promise<void> {
    try {
      const db = await this.dbPromise;
      await db.put(STORE_NAME, val, key);
    } catch (e) {
      console.warn('IDB set failed:', e);
    }
  }

  async delete(key: string): Promise<void> {
    try {
      const db = await this.dbPromise;
      await db.delete(STORE_NAME, key);
    } catch {}
  }

  async clear(): Promise<void> {
    try {
      const db = await this.dbPromise;
      await db.clear(STORE_NAME);
    } catch {}
  }
}

export const idb = new IndexedDbService();
