import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import { parsePineScript } from '../pine/parser.js';
import { analyzePineAST } from '../pine/analyzer.js';

const AnalyzePineSchema = z.object({
  pinetsCode: z.string().min(1).describe('Pine Script v5 code to analyze. Must start with //@version=5 and include indicator() and at least one plot(). Returns metadata without executing or generating a chart.'),
});

export function registerAnalyzePine(server: McpServer): void {
  server.registerTool(
    'analyze_pine_code',
    {
      title: 'Analyze Pine Code',
      description:
        'Analyze Pine Script v5 code and extract metadata without executing or generating a chart. ' +
        'Use this before generate_chart (mode B) to validate code, check supported functions, and preview plot names. ' +
        'Returns: indicator name, category (momentum/trend/volatility/volume), complexity, plots list, inputs, dependencies, isValid, errors, warnings.',
      inputSchema: AnalyzePineSchema,
    },
    async ({ pinetsCode }) => {

      try {
        const ast = parsePineScript(pinetsCode);
        const metadata = analyzePineAST(ast, pinetsCode);
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(metadata) }],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const result = {
          indicatorName: 'Unknown',
          category: 'custom',
          complexity: 'simple',
          plots: [],
          inputs: [],
          dependencies: [],
          isValid: false,
          errors: [message],
          warnings: [],
        };
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(result) }],
        };
      }
    },
  );
}
