import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import { listIndicators, getIndicator, upsertIndicator, deleteIndicator } from '../indicators.js';

const ManageIndicatorsSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('list').describe('List all available indicators (built-in + custom)'),
  }),
  z.object({
    action: z.literal('get').describe('Get the full Pine Script code and description for a specific indicator'),
    name: z.string().max(64).describe('Indicator name (e.g. "rsi", "macd", "my-custom-indicator")'),
  }),
  z.object({
    action: z.literal('upsert').describe(
      'Create or update a custom indicator. ' +
      'Built-in names (rsi, macd, bollinger, ema_cross, sma, atr, roc, squeeze, supertrend, ichimoku, macd_color, rsi_zonas, squeeze_momentum, vwap_bandas, emas_cruces, parabolic_sar) are protected. ' +
      'Code must be valid Pine Script v5 starting with //@version=5.',
    ),
    name: z.string().max(64).describe('Unique name for this indicator (snake_case recommended)'),
    code: z.string().max(50_000).describe('Complete Pine Script v5 code. Must start with //@version=5 and include indicator() and at least one plot().'),
    description: z.string().max(500).describe('Short description of what this indicator does and its key parameters'),
  }),
  z.object({
    action: z.literal('delete').describe('Delete a custom indicator. Built-in indicators cannot be deleted.'),
    name: z.string().max(64).describe('Indicator name to delete'),
  }),
]);

export function registerManageIndicators(server: McpServer): void {
  server.registerTool(
    'manage_indicators',
    {
      title: 'Manage Indicators',
      description:
        'Create, update, list, get, or delete named Pine Script v5 indicators. ' +
        'Built-in indicators (rsi, macd, bollinger, ema_cross, sma, atr, roc, squeeze, supertrend, ichimoku, macd_color, rsi_zonas, squeeze_momentum, vwap_bandas, emas_cruces, parabolic_sar) are read-only. ' +
        'Custom indicators are persisted to disk. ' +
        'Once saved, use the indicator name in generate_chart via the indicatorName field instead of repeating the full pinetsCode.',
      inputSchema: ManageIndicatorsSchema,
    },
    (input) => {
      try {
        switch (input.action) {
          case 'list': {
            const all = listIndicators();
            const rows = Object.entries(all).map(([name, entry]) =>
              `${entry.builtin ? '[built-in]' : '[custom] '} ${name.padEnd(20)} ${entry.description}`,
            );
            return {
              content: [{
                type: 'text' as const,
                text: JSON.stringify({
                  indicators: Object.fromEntries(
                    Object.entries(all).map(([k, v]) => [k, { description: v.description, builtin: v.builtin }]),
                  ),
                  summary: rows.join('\n'),
                }),
              }],
            };
          }

          case 'get': {
            const entry = getIndicator(input.name);
            if (!entry) {
              return {
                content: [{ type: 'text' as const, text: JSON.stringify({ error: `Indicator "${input.name}" not found.` }) }],
                isError: true,
              };
            }
            return {
              content: [{ type: 'text' as const, text: JSON.stringify({ name: input.name, ...entry }) }],
            };
          }

          case 'upsert': {
            if (!input.code.includes('//@version=5')) {
              return {
                content: [{ type: 'text' as const, text: JSON.stringify({ error: 'Code must start with //@version=5' }) }],
                isError: true,
              };
            }
            upsertIndicator(input.name, input.code, input.description);
            return {
              content: [{ type: 'text' as const, text: JSON.stringify({ ok: true, name: input.name, description: input.description }) }],
            };
          }

          case 'delete': {
            deleteIndicator(input.name);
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
