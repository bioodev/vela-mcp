export interface PointData {
  time: number;   // Significado varía por chart type:
                  //   yield-curve → duración en meses (1, 3, 6, 12, 24...)
                  //   options     → precio del strike (e.g. 45000, 50000...)
  value: number;
}

export interface CandlestickData {
  time: number;   // Unix timestamp en segundos
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface SeriesInput {
  name: string;
  data: number[];                                       // mismo length que ohlcv
  type?: 'line' | 'histogram' | 'area' | 'baseline';  // default: 'line'
  color?: string;
  position?: 'overlay' | 'panel';                      // default: 'panel'
  colors?: (string | null | undefined)[];               // color por barra (mismo length que data)
  priceLines?: Array<{ price: number; title?: string; color?: string; lineStyle?: 'solid' | 'dashed' | 'dotted'; lineWidth?: number }>; // hline
  // Campos que rellena el intérprete de Pine (no expuestos en el esquema MCP):
  id?: string;
  style?: 'line' | 'stepline' | 'circles';
  lineWidth?: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  histBase?: number;
  priceFormat?: {
    type: 'price' | 'percent';
    precision?: number;
  };
}

// Elementos visuales extra que produce el intérprete de Pine. Los arrays van alineados con
// las velas más `futureBars` barras futuras (para desplazamientos positivos como Ichimoku).
export type Pane = 'overlay' | 'panel';
export interface ChartMarker {
  i: number;
  position: 'aboveBar' | 'belowBar' | 'inBar' | 'atPriceTop' | 'atPriceBottom' | 'atPriceMiddle';
  shape: 'circle' | 'square' | 'arrowUp' | 'arrowDown';
  color: string;
  text?: string;
  size?: number;
  price?: number;
}
export interface ChartVisuals {
  futureBars?: number;
  legend?: Partial<Record<Pane, string>>;
  fills?: Array<{ pane: Pane; upper: number[]; lower: number[]; colors: (string | null)[]; title?: string }>;
  markers?: Array<{ pane: Pane; seriesId?: string; items: ChartMarker[] }>;
  backgrounds?: Array<{ pane: Pane; colors: (string | null)[] }>;
  barColors?: (string | null)[];
}

export interface Signal {
  time: number;
  type: 'BUY' | 'SELL' | 'NEUTRAL';
  indicator: string;
  reason: string;
  price: number;
  strength: number;  // 0.0 – 1.0
}

export interface PlotConfig {
  name: string;
  type: 'line' | 'histogram' | 'area' | 'baseline';
  color: string;
  position: 'overlay' | 'panel';
}

export interface ChartConfig {
  symbol: string;
  timeframe: string;
  chartType?: 'standard' | 'yield-curve' | 'options';
  width?: number;
  height?: number;
  theme?: string;
  backgroundColor?: string;
  textColor?: string;
  gridColor?: string;
  borderColor?: string;
  upColor?: string;
  downColor?: string;
  showVolume?: boolean;
  candleType?: 'candlestick' | 'bar' | 'line' | 'area' | 'baseline';
  layout?: 'auto' | 'single' | 'dual' | 'triple';
  outputFormat?: ('html' | 'png' | 'jpg')[];
  jpgQuality?: number;
  priceScale?: 'normal' | 'logarithmic' | 'percentage' | 'indexed100';
  locale?: 'es' | 'en';
}

export interface ChartResult {
  chartId: string;
  html: string;
  imageUrl?: string;
  indicatorName?: string;
  plots: string[];
  signals?: Signal[];
  renderTime: number;
}

export interface IndicatorMetadata {
  indicatorName: string;
  category: 'momentum' | 'trend' | 'volatility' | 'volume' | 'custom';
  complexity: 'simple' | 'medium' | 'complex';
  plots: Array<{
    name: string;
    type: string;
    color: string;
    position: 'main' | 'secondary' | 'overlay';
  }>;
  inputs: Array<{
    name: string;
    type: string;
    defaultValue: unknown;
  }>;
  dependencies: string[];
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

export interface PriceFormat {
  type: 'price' | 'volume' | 'percent';
  precision?: number;   // decimal places
  minMove?: number;     // minimum tick (e.g. 1 for integers, 0.01 for cents)
}

export interface MultiSeriesItem {
  name: string;
  data: PointData[];
  color?: string;
  type?: 'line' | 'area' | 'histogram' | 'baseline';
  priceFormat?: PriceFormat;
}

export interface CompiledIndicator {
  calculate: (data: CandlestickData[], params?: Record<string, unknown>) => Record<string, number[]>;
  metadata: IndicatorMetadata;
}
