import type { ChartType } from '../store/syncStore';
import {
  getProviderFromSymbol,
  getProviderDisplayName,
  L2_CAPABLE_PROVIDERS,
  isL2ProviderKey,
} from './timeframeSupport';

export { L2_CAPABLE_PROVIDERS };

export interface ChartTypeSupportResult {
  supported: boolean;
  provider: string;
  providerDisplay: string;
  reason?: string;
}

/**
 * Checks whether a chart type is supported by the active symbol's data provider.
 * 'footprint' and 'heatmap' require a Level 2 orderflow feed with aggressive ticks/depth.
 */
export function isChartTypeSupported(symbol: string, chartType: ChartType): ChartTypeSupportResult {
  const provider = getProviderFromSymbol(symbol);
  const providerDisplay = getProviderDisplayName(provider);

  if (chartType === 'footprint' || chartType === 'heatmap') {
    const isL2 = isL2ProviderKey(provider);
    if (!isL2) {
      const label = chartType === 'heatmap' ? 'L2 Heatmap' : 'Footprint';
      return {
        supported: false,
        provider,
        providerDisplay,
        reason: `${label} requires Level 2 orderflow feed (e.g. DataBridge). ${providerDisplay} is Level 1 only.`,
      };
    }
  }

  return {
    supported: true,
    provider,
    providerDisplay,
  };
}

/**
 * Returns a fallback chart type if the requested chart type is not supported by the symbol's provider.
 * If chartType is 'footprint' and the symbol's provider is not Level 2 capable, falls back to 'candles'.
 */
export function getFallbackChartType(symbol: string, chartType?: ChartType): ChartType {
  const ct = chartType || 'candles';
  const support = isChartTypeSupported(symbol, ct);
  if (!support.supported) {
    return 'candles';
  }
  return ct;
}
