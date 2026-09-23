import type { CandlestickData } from '../types.js';

// Aliases de columnas aceptados (case-insensitive)
const COL_TIME   = ['time', 'timestamp', 'date', 'datetime', 't', 'ts'];
const COL_OPEN   = ['open', 'o'];
const COL_HIGH   = ['high', 'h'];
const COL_LOW    = ['low', 'l'];
const COL_CLOSE  = ['close', 'c', 'price'];
const COL_VOLUME = ['volume', 'vol', 'v'];

function detectDelimiter(firstLine: string): string {
  const tabs   = (firstLine.match(/\t/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  const semis  = (firstLine.match(/;/g) ?? []).length;
  if (tabs >= commas && tabs >= semis) return '\t';
  if (semis > commas) return ';';
  return ',';
}

function findCol(headers: string[], aliases: string[]): number {
  return headers.findIndex(h => aliases.includes(h.toLowerCase().trim()));
}

function parseTime(raw: string): number {
  const trimmed = raw.trim();

  // Número puro
  if (/^\d+$/.test(trimmed)) {
    const n = parseInt(trimmed, 10);
    // Si es milliseconds (13 dígitos) → convertir a segundos
    return n > 1e12 ? Math.floor(n / 1000) : n;
  }

  // ISO date string → Date
  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) return Math.floor(d.getTime() / 1000);

  throw new Error(`Cannot parse time value: "${trimmed}"`);
}

export interface ParseResult {
  data: CandlestickData[];
  detectedDelimiter: 'csv' | 'tsv' | 'ssv';
  rowsParsed: number;
  rowsSkipped: number;
}

export function parseOhlcvText(text: string): ParseResult {
  const lines = text.trim().split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) throw new Error('Input must have a header row and at least one data row');

  const delimiter = detectDelimiter(lines[0]);
  const detectedDelimiter = delimiter === '\t' ? 'tsv' : delimiter === ';' ? 'ssv' : 'csv';

  const headers = lines[0].split(delimiter);
  const iTime   = findCol(headers, COL_TIME);
  const iOpen   = findCol(headers, COL_OPEN);
  const iHigh   = findCol(headers, COL_HIGH);
  const iLow    = findCol(headers, COL_LOW);
  const iClose  = findCol(headers, COL_CLOSE);
  const iVolume = findCol(headers, COL_VOLUME);

  if (iTime === -1)  throw new Error(`Column "time" not found. Accepted names: ${COL_TIME.join(', ')}`);
  if (iOpen === -1)  throw new Error(`Column "open" not found. Accepted names: ${COL_OPEN.join(', ')}`);
  if (iHigh === -1)  throw new Error(`Column "high" not found. Accepted names: ${COL_HIGH.join(', ')}`);
  if (iLow === -1)   throw new Error(`Column "low" not found. Accepted names: ${COL_LOW.join(', ')}`);
  if (iClose === -1) throw new Error(`Column "close" not found. Accepted names: ${COL_CLOSE.join(', ')}`);

  const data: CandlestickData[] = [];
  let rowsSkipped = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(delimiter);
    try {
      const candle: CandlestickData = {
        time:  parseTime(cols[iTime]),
        open:  parseFloat(cols[iOpen]),
        high:  parseFloat(cols[iHigh]),
        low:   parseFloat(cols[iLow]),
        close: parseFloat(cols[iClose]),
      };
      if (iVolume !== -1 && cols[iVolume]?.trim()) {
        candle.volume = parseFloat(cols[iVolume]);
      }
      if ([candle.open, candle.high, candle.low, candle.close].some(isNaN)) {
        rowsSkipped++;
        continue;
      }
      data.push(candle);
    } catch {
      rowsSkipped++;
    }
  }

  if (data.length === 0) throw new Error('No valid rows found after parsing');

  // Ordenar por tiempo ascendente
  data.sort((a, b) => a.time - b.time);

  return { data, detectedDelimiter, rowsParsed: data.length, rowsSkipped };
}
