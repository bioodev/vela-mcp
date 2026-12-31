// Utilidades de escape para el HTML generado. Todo dato del usuario que llegue al
// documento pasa por aquí: texto en HTML, literales JS y JSON embebido en <script>.

const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};

/** Escapa texto para insertarlo en contenido HTML o en un atributo. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ENTITIES[ch]);
}

/**
 * Serializa a JSON seguro para incrustar dentro de un <script>.
 * Escapa `<`, `>`, `&` (evita `</script>` y `<!--`) y los separadores de línea Unicode.
 */
export function safeJson(value: unknown): string {
  return (JSON.stringify(value) ?? 'null')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/[\u2028]/g, '\\u2028')
    .replace(/[\u2029]/g, '\\u2029');
}

/** Literal de cadena JS (entre comillas dobles) seguro dentro de un <script>. */
export const jsString = (value: unknown): string => safeJson(String(value ?? ''));

// Hex (#rgb, #rgba, #rrggbb, #rrggbbaa), nombre CSS o rgb()/rgba()/hsl()/hsla() con argumentos simples.
const COLOR_RE = /^(#[0-9a-f]{3,8}|[a-z]{3,30}|(?:rgb|hsl)a?\([0-9a-z.,%\s/+-]{1,60}\))$/i;

export function isSafeColor(value: unknown): value is string {
  return typeof value === 'string' && COLOR_RE.test(value.trim());
}

/** Devuelve el color si es válido; si no, `fallback`. Evita inyección en CSS/JS. */
export function safeColor(value: unknown, fallback: string): string {
  return isSafeColor(value) ? value.trim() : fallback;
}

// Controles C0/C1, marcas y overrides de dirección (bidi) y separadores de línea Unicode.
const UNSAFE_TEXT_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;

/**
 * Texto plano para dibujar en el canvas (etiquetas de dibujos y operaciones): sin caracteres
 * de control ni overrides bidi, espacios colapsados y recortado a `max` caracteres. No escapa
 * HTML porque nunca se inserta como HTML: viaja en JSON (`safeJson`) y se pinta con `fillText`.
 */
export function cleanText(value: unknown, max = 80): string {
  const s = String(value ?? '').replace(UNSAFE_TEXT_RE, ' ').replace(/\s+/g, ' ').trim();
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : s;
}
