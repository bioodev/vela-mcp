import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';

export interface Theme {
  background: string;
  text: string;
  grid: string;
  border: string;
  up: string;
  down: string;
}

export interface ThemeEntry {
  theme: Theme;
  builtin: boolean;
}

const BUILT_IN: Record<string, Theme> = {
  dark: {
    background: '#131722', text: '#d1d4dc', grid: '#1e222d', border: '#2a2e39',
    up: '#26a69a', down: '#ef5350',
  },
  light: {
    background: '#ffffff', text: '#131722', grid: '#f0f3fa', border: '#e0e3eb',
    up: '#26a69a', down: '#ef5350',
  },
  nord: {
    background: '#2e3440', text: '#d8dee9', grid: '#3b4252', border: '#434c5e',
    up: '#a3be8c', down: '#bf616a',
  },
  monokai: {
    background: '#272822', text: '#f8f8f2', grid: '#3e3d32', border: '#49483e',
    up: '#a6e22e', down: '#f92672',
  },
  solarized: {
    background: '#002b36', text: '#839496', grid: '#073642', border: '#586e75',
    up: '#859900', down: '#dc322f',
  },
  midnight: {
    background: '#0d1117', text: '#e6edf3', grid: '#161b22', border: '#21262d',
    up: '#3fb950', down: '#f85149',
  },
};

const THEMES_PATH = resolve(process.env.THEMES_PATH ?? './themes.json');

let custom: Record<string, Theme> = {};

function load() {
  if (!existsSync(THEMES_PATH)) return;
  try {
    custom = JSON.parse(readFileSync(THEMES_PATH, 'utf8'));
  } catch {
    custom = {};
  }
}

function save() {
  writeFileSync(THEMES_PATH, JSON.stringify(custom, null, 2), 'utf8');
}

load();

export function getTheme(name: string): Theme | undefined {
  return custom[name] ?? BUILT_IN[name];
}

export function listThemes(): Record<string, ThemeEntry> {
  const result: Record<string, ThemeEntry> = {};
  for (const [k, v] of Object.entries(BUILT_IN)) {
    result[k] = { theme: v, builtin: true };
  }
  for (const [k, v] of Object.entries(custom)) {
    result[k] = { theme: v, builtin: false };
  }
  return result;
}

export function upsertTheme(name: string, theme: Theme): void {
  if (name in BUILT_IN) throw new Error(`"${name}" is a built-in theme and cannot be overwritten. Choose a different name.`);
  custom[name] = theme;
  save();
}

export function deleteTheme(name: string): void {
  if (name in BUILT_IN) throw new Error(`"${name}" is a built-in theme and cannot be deleted.`);
  if (!(name in custom)) throw new Error(`Theme "${name}" not found.`);
  delete custom[name];
  save();
}

export function resolveTheme(
  themeName: string | undefined,
  overrides: Partial<Theme & { backgroundColor?: string; textColor?: string; gridColor?: string; borderColor?: string; upColor?: string; downColor?: string }>,
): Theme {
  const base = getTheme(themeName ?? 'dark') ?? BUILT_IN.dark;
  return {
    background: overrides.backgroundColor ?? base.background,
    text:       overrides.textColor       ?? base.text,
    grid:       overrides.gridColor       ?? base.grid,
    border:     overrides.borderColor     ?? base.border,
    up:         overrides.upColor         ?? base.up,
    down:       overrides.downColor       ?? base.down,
  };
}
