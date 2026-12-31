import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

// Raíz del proyecto: src/utils/ y dist/utils/ quedan a la misma profundidad.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Carpeta de valores por defecto versionados (solo lectura). */
export const DEFAULTS_DIR = resolve(ROOT, 'data', 'defaults');

/** Carpeta de datos del usuario (ignorada por git). Configurable con VELA_DATA_DIR. */
export function userDataDir(): string {
  return resolve(process.env.VELA_DATA_DIR ?? './data/user');
}

type Dict<T> = Record<string, T>;

function readJson<T>(path: string): Dict<T> | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Dict<T>;
  } catch (e) {
    console.error(`[vela] No se pudo leer ${path}: ${(e as Error).message}`);
  }
  return undefined;
}

/** Escritura atómica: archivo temporal en la misma carpeta + rename. */
export function writeJsonAtomic(path: string, data: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    renameSync(tmp, path);
  } catch (e) {
    try { unlinkSync(tmp); } catch { /* ya no existe */ }
    throw e;
  }
}

export interface StoreFiles<T> {
  /** Entradas versionadas (data/defaults/<file>). */
  defaults: Dict<T>;
  /** Entradas del usuario (VELA_DATA_DIR/<file>, o la ruta explícita de la variable heredada). */
  user: Dict<T>;
  /** Ruta del archivo del usuario, donde se guardan los cambios. */
  userPath: string;
}

/**
 * Carga defaults + datos del usuario. Si el archivo del usuario no existe y hay un archivo
 * antiguo en la raíz (./themes.json, ./indicators.json), migra su contenido una sola vez.
 * `legacyEnv` (THEMES_PATH / INDICATORS_PATH) se mantiene como ruta explícita del archivo del usuario.
 */
export function loadStore<T>(file: string, legacyEnv: string): StoreFiles<T> {
  const defaults = readJson<T>(resolve(DEFAULTS_DIR, file)) ?? {};
  const explicit = process.env[legacyEnv];
  const userPath = explicit ? resolve(explicit) : resolve(userDataDir(), file);
  let user = readJson<T>(userPath);

  if (!user) {
    user = {};
    const legacyPath = resolve(file);
    if (legacyPath !== userPath && existsSync(legacyPath)) {
      const legacy = readJson<T>(legacyPath) ?? {};
      // Lo que ya es idéntico a un valor por defecto no se copia.
      for (const [k, v] of Object.entries(legacy)) {
        if (JSON.stringify(defaults[k]) !== JSON.stringify(v)) user[k] = v;
      }
      try {
        writeJsonAtomic(userPath, user);
        console.warn(`[vela] Migrado ${legacyPath} -> ${userPath} (${Object.keys(user).length} entradas propias). El archivo antiguo ya no se usa; puedes borrarlo.`);
      } catch (e) {
        console.error(`[vela] No se pudo migrar ${legacyPath}: ${(e as Error).message}`);
      }
    }
  }
  return { defaults, user, userPath };
}
