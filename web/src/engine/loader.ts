import { Engine, workerTransport } from './engine';

export type Flavor = 'full' | 'full-single' | 'lite' | 'lite-single';
export type Preference = 'full' | 'lite';

export const FLAVOR_LABEL: Record<Flavor, string> = {
  full: 'Complète NNUE · multi-thread',
  'full-single': 'Complète NNUE · 1 thread',
  lite: 'Lite · multi-thread',
  'lite-single': 'Lite · 1 thread',
};

export interface DeviceInfo {
  isolated: boolean;
  cores: number;
  /** navigator.deviceMemory (Go), quand le navigateur l'expose. */
  memoryGb?: number;
  mobile: boolean;
}

export function detectDevice(): DeviceInfo {
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } };
  const mobile =
    nav.userAgentData?.mobile ??
    (/Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) || matchMedia('(pointer: coarse)').matches);
  return {
    isolated: !!globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined',
    cores: nav.hardwareConcurrency || 1,
    memoryGb: nav.deviceMemory,
    mobile,
  };
}

/** Sur mobile ou appareil modeste : lite par défaut (la complète reste à un toucher). */
export function defaultPreference(d: DeviceInfo): Preference {
  if (d.mobile || d.cores <= 2 || (d.memoryGb !== undefined && d.memoryGb < 4)) return 'lite';
  return 'full';
}

export interface FlavorChoice {
  flavor: Flavor;
  threads: number;
  notes: string[];
}

export function pickFlavor(pref: Preference, d: DeviceInfo): FlavorChoice {
  const notes: string[] = [];
  let base: 'full' | 'lite' = pref;
  if (pref === 'full' && d.memoryGb !== undefined && d.memoryGb < 2) {
    base = 'lite';
    notes.push('Mémoire insuffisante pour la version complète : version lite utilisée.');
  }
  if (!d.isolated) notes.push('Page non isolée (COOP/COEP absents) : moteur en 1 thread.');
  const flavor: Flavor = d.isolated ? base : `${base}-single`;
  const threads = d.isolated ? Math.max(1, Math.min(32, d.cores - 1)) : 1;
  return { flavor, threads, notes };
}

/** Versions à essayer ensuite si le chargement échoue. */
export function fallbacks(f: Flavor): Flavor[] {
  switch (f) {
    case 'full':
      return ['lite', 'lite-single'];
    case 'full-single':
      return ['lite-single'];
    case 'lite':
      return ['lite-single'];
    case 'lite-single':
      return [];
  }
}

interface FileInfo {
  file: string;
  size: number;
}
export interface WasmInfo extends FileInfo {
  /** Gros fichiers : morceaux à recoller dans l'ordre (limite de taille des hébergeurs). */
  parts?: FileInfo[];
}
export interface Manifest {
  version: string;
  build: string;
  flavors: Record<Flavor, { js: FileInfo; wasm: WasmInfo }>;
}

const BASE = import.meta.env?.BASE_URL ?? '/';
let manifestPromise: Promise<Manifest> | null = null;

export function getManifest(): Promise<Manifest> {
  manifestPromise ??= fetch(`${BASE}engine/manifest.json`, { cache: 'no-cache' }).then(r => {
    if (!r.ok) throw new Error('manifest du moteur introuvable');
    return r.json();
  });
  return manifestPromise;
}

const CACHE_PREFIX = 'stockfish-engine-';
const cacheName = (m: Manifest) => `${CACHE_PREFIX}${m.version}`;
const wasmUrl = (m: Manifest, f: Flavor) => `${BASE}engine/${m.flavors[f].wasm.file}?v=${m.version}`;

export async function isCached(f: Flavor): Promise<boolean> {
  if (!('caches' in globalThis)) return false;
  const m = await getManifest();
  const c = await caches.open(cacheName(m));
  return !!(await c.match(wasmUrl(m, f)));
}

export async function wasmSizeMb(f: Flavor): Promise<number> {
  const m = await getManifest();
  return m.flavors[f].wasm.size / 1048576;
}

export type Progress = (loadedBytes: number, totalBytes: number) => void;

/**
 * Récupère le .wasm : depuis le cache (Cache API) s'il y est déjà, sinon le
 * télécharge une seule fois en rapportant la progression, et le met en cache.
 */
export async function loadWasm(f: Flavor, onProgress?: Progress): Promise<Blob> {
  const m = await getManifest();
  const url = wasmUrl(m, f);
  const total = m.flavors[f].wasm.size;
  const cache = 'caches' in globalThis ? await caches.open(cacheName(m)).catch(() => null) : null;

  if (cache) {
    const hit = await cache.match(url);
    if (hit) {
      onProgress?.(total, total);
      return wasmBlob(await hit.blob());
    }
    // Purge des anciennes versions du moteur.
    caches.keys().then(keys => {
      for (const k of keys) if (k.startsWith(CACHE_PREFIX) && k !== cacheName(m)) caches.delete(k);
    });
  }

  const parts = m.flavors[f].wasm.parts;
  if (parts?.length) {
    const blob = await fetchParts(m, parts, total, onProgress);
    if (cache) {
      try {
        await cache.put(url, new Response(blob, { headers: { 'Content-Type': 'application/wasm' } }));
      } catch {
        /* quota dépassé : on garde le fichier en mémoire seulement */
      }
    }
    return blob;
  }

  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Téléchargement du moteur impossible (HTTP ${res.status})`);

  if (cache) {
    // Une branche du flux part dans le cache, l'autre sert à compter les octets.
    const [toCache, toCount] = res.body.tee();
    const put = cache.put(url, new Response(toCache, { headers: { 'Content-Type': 'application/wasm' } }));
    await countBytes(toCount, total, onProgress);
    try {
      await put;
      const hit = await cache.match(url);
      if (hit) return wasmBlob(await hit.blob());
    } catch {
      /* quota dépassé : on retélécharge sans cache ci-dessous */
    }
    return wasmBlob(await (await fetch(url)).blob());
  }

  const chunks: Uint8Array[] = [];
  await countBytes(res.body, total, onProgress, chunks);
  return new Blob(chunks as BlobPart[], { type: 'application/wasm' });
}

/** Télécharge les morceaux en parallèle et les recolle dans l'ordre. */
async function fetchParts(m: Manifest, parts: FileInfo[], total: number, onProgress?: Progress): Promise<Blob> {
  const loaded = parts.map(() => 0);
  const report = () => onProgress?.(Math.min(total, loaded.reduce((s, x) => s + x, 0)), total);
  const blobs = await Promise.all(
    parts.map(async (p, i) => {
      const res = await fetch(`${BASE}engine/${p.file}?v=${m.version}`);
      if (!res.ok || !res.body) throw new Error(`Téléchargement du moteur impossible (HTTP ${res.status})`);
      const chunks: Uint8Array[] = [];
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded[i] += value.byteLength;
        report();
      }
      return new Blob(chunks as BlobPart[]);
    }),
  );
  return new Blob(blobs, { type: 'application/wasm' });
}

async function countBytes(
  stream: ReadableStream<Uint8Array>,
  total: number,
  onProgress?: Progress,
  keep?: Uint8Array[],
): Promise<void> {
  const reader = stream.getReader();
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    loaded += value.byteLength;
    keep?.push(value);
    onProgress?.(Math.min(loaded, total), total);
  }
}

// Garantit le type MIME (requis par WebAssembly.instantiateStreaming) sans copier les données.
const wasmBlob = (b: Blob) => (b.type === 'application/wasm' ? b : b.slice(0, b.size, 'application/wasm'));

export interface LoadedEngine {
  engine: Engine;
  flavor: Flavor;
  threads: number;
  name: string;
  dispose(): void;
}

/** Télécharge (ou lit du cache) puis démarre le moteur dans un Web Worker. */
export async function startEngine(
  flavor: Flavor,
  threads: number,
  hashMb: number,
  onProgress?: Progress,
  onPhase?: (phase: 'download' | 'init') => void,
): Promise<LoadedEngine> {
  const m = await getManifest();
  onPhase?.('download');
  const blob = await loadWasm(flavor, onProgress);
  onPhase?.('init');
  const blobUrl = URL.createObjectURL(blob);
  const jsUrl = `${BASE}engine/${m.flavors[flavor].js.file}?v=${m.version}#${encodeURIComponent(blobUrl)}`;
  const worker = new Worker(jsUrl);
  const engine = new Engine(workerTransport(worker));
  const dispose = () => {
    engine.terminate();
    URL.revokeObjectURL(blobUrl);
  };
  let timer = 0;
  const failure = new Promise<never>((_, reject) => {
    worker.addEventListener('error', e => reject(new Error(e.message || 'le Web Worker du moteur a planté')));
    timer = self.setTimeout(() => reject(new Error('le moteur ne répond pas (délai dépassé)')), 120_000);
  });
  failure.catch(() => {});
  const isMulti = flavor === 'full' || flavor === 'lite';
  try {
    await Promise.race([
      engine.init({
        Threads: isMulti ? threads : 1,
        Hash: hashMb,
        MultiPV: 3,
      }),
      failure,
    ]);
  } catch (e) {
    dispose();
    throw e;
  } finally {
    clearTimeout(timer);
  }
  return {
    engine,
    flavor,
    threads: isMulti ? threads : 1,
    name: engine.id.get('name') ?? `Stockfish ${m.build}`,
    dispose,
  };
}
