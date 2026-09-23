import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import { listThemes, getTheme, upsertTheme, deleteTheme } from '../themes.js';

const ThemeSchema = z.object({
  background: z.string().describe('Background color (hex)'),
  text:       z.string().describe('Axis label / text color (hex)'),
  grid:       z.string().describe('Grid line color (hex)'),
  border:     z.string().describe('Axis border / scale separator color (hex)'),
  up:         z.string().describe('Bullish / positive color (hex)'),
  down:       z.string().describe('Bearish / negative color (hex)'),
});

const ManageThemesSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('list').describe('List all available themes (built-in + custom)'),
  }),
  z.object({
    action: z.literal('get').describe('Get the full color values for a specific theme'),
    name:   z.string().describe('Theme name'),
  }),
  z.object({
    action: z.literal('upsert').describe('Create or update a custom theme. Built-in names are protected.'),
    name:   z.string().describe('Theme name (must not be a built-in name)'),
    theme:  ThemeSchema,
  }),
  z.object({
    action: z.literal('delete').describe('Delete a custom theme. Built-in themes cannot be deleted.'),
    name:   z.string().describe('Theme name to delete'),
  }),
]);

export function registerManageThemes(server: McpServer): void {
  server.registerTool(
    'manage_themes',
    {
      title: 'Manage Chart Themes',
      description:
        'Create, update, list, get, or delete color themes for charts. ' +
        'Built-in themes (dark, light, nord, monokai, solarized, midnight) are read-only. ' +
        'Custom themes are persisted to disk and available immediately in generate_chart via the options.theme field.',
      inputSchema: ManageThemesSchema,
    },
    (input) => {
      try {
        switch (input.action) {
          case 'list': {
            const themes = listThemes();
            const rows = Object.entries(themes).map(([name, entry]) =>
              `${entry.builtin ? '[built-in]' : '[custom] '} ${name.padEnd(16)} bg:${entry.theme.background}  up:${entry.theme.up}  down:${entry.theme.down}`,
            );
            return {
              content: [{
                type: 'text' as const,
                text: JSON.stringify({
                  themes: Object.fromEntries(
                    Object.entries(themes).map(([k, v]) => [k, { ...v.theme, builtin: v.builtin }]),
                  ),
                  summary: rows.join('\n'),
                }),
              }],
            };
          }

          case 'get': {
            const theme = getTheme(input.name);
            if (!theme) {
              return {
                content: [{ type: 'text' as const, text: JSON.stringify({ error: `Theme "${input.name}" not found.` }) }],
                isError: true,
              };
            }
            return {
              content: [{ type: 'text' as const, text: JSON.stringify({ name: input.name, theme }) }],
            };
          }

          case 'upsert': {
            upsertTheme(input.name, input.theme);
            return {
              content: [{ type: 'text' as const, text: JSON.stringify({ ok: true, name: input.name, theme: input.theme }) }],
            };
          }

          case 'delete': {
            deleteTheme(input.name);
            return {
              content: [{ type: 'text' as const, text: JSON.stringify({ ok: true, deleted: input.name }) }],
            };
          }
        }
      } catch (err) {
        return {
          content: [{ type: 'text' as const, text: JSON.stringify({ error: (err as Error).message }) }],
          isError: true,
        };
      }
    },
  );
}
