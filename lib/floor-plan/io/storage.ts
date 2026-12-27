import type { CatalogItem } from "../catalog/furniture";
import { LAYERS } from "../model/factory";
import { projectSchema, type Project } from "../model/schema";

/**
 * Projects live in the visitor's browser (IndexedDB). Nothing is sent to a
 * server, so the feature needs no database or functions when deployed.
 */

const DB = "patriaworks-floor-plan";
const PROJECTS = "projects";
const BACKUPS = "backups";
const LAST = "fp_last_project";
const DRAFT = "fp_draft";
const FAVORITES = "fp_favorites";
const CUSTOM = "fp_custom_items";
const BACKUP_EVERY = 5 * 60_000;
const BACKUP_KEEP = 12;

export interface ProjectInfo {
  id: string;
  name: string;
  updatedAt: number;
  floors: number;
}
export interface Backup {
  key: string;
  projectId: string;
  savedAt: number;
}
interface StoredBackup extends Backup {
  project: Project;
}

let connection: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  connection ??= new Promise((done, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(PROJECTS, { keyPath: "id" });
      req.result.createObjectStore(BACKUPS, { keyPath: "key" }).createIndex("projectId", "projectId");
    };
    req.onsuccess = () => done(req.result);
    req.onerror = () => {
      connection = null;
      fail(req.error);
    };
  });
  return connection;
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((done, fail) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => done(req.result);
    tx.onerror = tx.onabort = () => fail(tx.error ?? req.error);
  });
}

/** Rejects files that are not a complete, valid project. */
export function parseProject(data: unknown): Project {
  const parsed = projectSchema.parse(data);
  // Projects from before land was added have no layer for it
  const missing = parsed.layers.some((l) => l.id === "site") ? [] : LAYERS.filter((l) => l.id === "site").map((l) => ({ ...l }));
  const project = { ...parsed, layers: [...missing, ...parsed.layers] };
  const layers = new Set(project.layers.map((l) => l.id));
  const fallback = layers.has("furniture") ? "furniture" : parsed.layers[0].id;
  return {
    ...project,
    floors: project.floors.map((f) => ({
      ...f,
      elements: f.elements.map((e) => (layers.has(e.layerId) ? e : { ...e, layerId: fallback })),
    })),
  };
}

export async function saveProject(project: Project): Promise<void> {
  await run(PROJECTS, "readwrite", (s) => s.put(project));
  localStorage.setItem(LAST, project.id);
  localStorage.removeItem(DRAFT);
  await backup(project);
}

async function backup(project: Project) {
  const list = await listBackups(project.id);
  if (list[0] && project.updatedAt - list[0].savedAt < BACKUP_EVERY) return;
  const entry: StoredBackup = { key: `${project.id}:${project.updatedAt}`, projectId: project.id, savedAt: project.updatedAt, project };
  await run(BACKUPS, "readwrite", (s) => s.put(entry));
  for (const old of list.slice(BACKUP_KEEP - 1)) await run(BACKUPS, "readwrite", (s) => s.delete(old.key));
}

export async function listBackups(projectId: string): Promise<Backup[]> {
  const all = (await run(BACKUPS, "readonly", (s) => s.index("projectId").getAll(projectId))) as StoredBackup[];
  return all.map(({ key, savedAt }) => ({ key, projectId, savedAt })).sort((a, b) => b.savedAt - a.savedAt);
}

export async function readBackup(key: string): Promise<Project> {
  const entry = (await run(BACKUPS, "readonly", (s) => s.get(key))) as StoredBackup;
  return parseProject(entry.project);
}

export async function listProjects(): Promise<ProjectInfo[]> {
  const all = (await run(PROJECTS, "readonly", (s) => s.getAll())) as Project[];
  return all
    .map((p) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, floors: p.floors?.length ?? 0 }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Reads a project, falling back to its newest readable backup. */
export async function readProject(id: string): Promise<{ project: Project; recovered: boolean } | null> {
  const stored = await run(PROJECTS, "readonly", (s) => s.get(id));
  if (!stored) return null;
  try {
    return { project: parseProject(stored), recovered: false };
  } catch {
    for (const b of await listBackups(id)) {
      try {
        return { project: await readBackup(b.key), recovered: true };
      } catch {
        // Try the next older backup
      }
    }
    return null;
  }
}

export async function deleteProject(id: string): Promise<void> {
  await run(PROJECTS, "readwrite", (s) => s.delete(id));
  for (const b of await listBackups(id)) await run(BACKUPS, "readwrite", (s) => s.delete(b.key));
  if (localStorage.getItem(LAST) === id) localStorage.removeItem(LAST);
}

/** Synchronous copy for the moment the tab closes, when IndexedDB is too slow. */
export function saveDraft(project: Project) {
  try {
    localStorage.setItem(DRAFT, JSON.stringify(project));
  } catch {
    // Larger than the quota: the last autosave still stands
  }
}

/** The project to open on arrival: the newest of the last save and the draft. */
export async function restoreSession(): Promise<{ project: Project; recovered: boolean } | null> {
  let draft: Project | null = null;
  try {
    const raw = localStorage.getItem(DRAFT);
    if (raw) draft = parseProject(JSON.parse(raw));
  } catch {
    localStorage.removeItem(DRAFT);
  }
  const last = localStorage.getItem(LAST);
  const saved = last ? await readProject(last) : null;
  if (draft && (!saved || (draft.id === saved.project.id && draft.updatedAt > saved.project.updatedAt))) {
    return { project: draft, recovered: true };
  }
  return saved;
}

const readList = <T>(key: string): T[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
};
const writeList = (key: string, value: unknown[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is full or blocked: the list still works for this visit
  }
};

export const readFavorites = () => readList<string>(FAVORITES);
export const writeFavorites = (ids: string[]) => writeList(FAVORITES, ids);
export const readCustomItems = () => readList<CatalogItem>(CUSTOM);
export const writeCustomItems = (items: CatalogItem[]) => writeList(CUSTOM, items);
