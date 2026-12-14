import React, { useMemo, useState, useEffect } from 'react';
import { useSyncStore, createDefaultVolumeIndicator } from '../../store/syncStore';
import type { IndicatorInstance, IndicatorCategory } from '../../indicators/types';
import { INDICATOR_REGISTRY } from '../../indicators/registry';
import { normalizeIndicatorId } from '../../indicators/migration';
import {
  isVolumeIndicatorType,
  isKzpIndicator,
  isFootprintImbalanceChartIndicator,
  isFvgIfvgIndicator,
  isBigTradesIndicator,
  isVpVwapLevelsIndicator,
} from '../../indicators/UniversalIndicatorConnector';
import { Eye, EyeOff, Settings, X, ChevronDown, ChevronUp } from 'lucide-react';
import { isLightColor } from '../../utils/colorUtils';

interface IndicatorLegendItemProps {
  paneId: string;
  indicator: IndicatorInstance;
  values: Record<string, number | null>;
  precision: number;
}

export const IndicatorLegendItem: React.FC<IndicatorLegendItemProps> = ({
  paneId,
  indicator: ind,
  values,
  precision,
}) => {
  const toggleIndicatorVisibility = useSyncStore((s) => s.toggleIndicatorVisibility);
  const openIndicatorSettings = useSyncStore((s) => s.openIndicatorSettings);
  const removeIndicatorFromPane = useSyncStore((s) => s.removeIndicatorFromPane);
  const chartSettings = useSyncStore((s) => s.panes[paneId]?.settings || s.chartSettings);

  const isLightCanvas = useMemo(() => {
    return isLightColor(chartSettings?.canvasBgColor || '#131722');
  }, [chartSettings?.canvasBgColor]);

  // High contrast text colors:
  const textColor = useMemo(() => {
    if (isLightCanvas) {
      return isLightColor(chartSettings?.scalesTextColor) ? '#131722' : (chartSettings?.scalesTextColor || '#131722');
    }
    return !isLightColor(chartSettings?.scalesTextColor) && chartSettings?.scalesTextColor === '#131722'
      ? '#f0f3fa'
      : (chartSettings?.scalesTextColor || '#f0f3fa');
  }, [isLightCanvas, chartSettings?.scalesTextColor]);

  const paramsColor = isLightCanvas ? '#374151' : '#b2b5be';
  const buttonColor = isLightCanvas ? '#4b5563' : '#9ca3af';

  const statusTextSize = chartSettings?.scalesTextSize || 11;
  const primaryColor = Object.values(ind.styles)[0]?.color || '#2962ff';

  const def = INDICATOR_REGISTRY[ind.type] || INDICATOR_REGISTRY[normalizeIndicatorId(ind.type)];
  const displayName = def?.shortName || ind.name;

  const effectivePrecision =
    ind.precision !== undefined && ind.precision !== 'default'
      ? Number(ind.precision)
      : precision;

  const paramsSummary =
    isKzpIndicator(ind.type)
      ? [
          ind.inputs?.useKz1 !== false ? String(ind.inputs?.kz1Title || 'ASIA') : '',
          ind.inputs?.useKz2 !== false ? String(ind.inputs?.kz2Title || 'LNDN') : '',
          ind.inputs?.useKz3 !== false ? String(ind.inputs?.kz3Title || 'NYAM') : '',
          ind.inputs?.useKz4 === true ? String(ind.inputs?.kz4Title || 'NYL') : '',
          ind.inputs?.useKz5 === true ? String(ind.inputs?.kz5Title || 'NYPM') : '',
          ind.inputs?.useKz6 === true ? String(ind.inputs?.kz6Title || 'RTH') : '',
        ]
          .filter(Boolean)
          .join(' ')
      : isFootprintImbalanceChartIndicator(ind.type)
      ? `${ind.inputs?.ratio1 ?? 6}x · min${ind.inputs?.minImbalanceVol ?? 2} · stk${ind.inputs?.minStackCount ?? 2}`
    : isFvgIfvgIndicator(ind.type)
      ? `${ind.inputs?.showLastFvgs ?? 1} FVG${ind.inputs?.orderflowConfluence === true ? ' · OF' : ''} · $${ind.inputs?.riskAmount ?? 250}`
      : isBigTradesIndicator(ind.type)
      ? `>=${ind.inputs?.minTradeSize ?? 25}${ind.inputs?.aggregatePeriodEnabled !== false ? ` · ${ind.inputs?.aggregatePeriodMs ?? 10}ms` : ''}`
      : isVpVwapLevelsIndicator(ind.type)
      ? [
          String(ind.inputs?.htfResolution || '15m'),
          ind.inputs?.showTodayEth !== false ? 'tETH' : '',
          ind.inputs?.showTodayRth !== false ? 'tRTH' : '',
          ind.inputs?.showPrevRth !== false ? 'yRTH' : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : isVolumeIndicatorType(ind.type)
      ? ind.styles?.ma?.visible
        ? String(ind.inputs?.maLength || 20)
        : ''
      : Object.entries(ind.inputs || {})
          .filter(
            ([k, v]) =>
              k !== 'code' &&
              k !== 'script' &&
              k !== 'permissions' &&
              (typeof v !== 'boolean' || v === true)
          )
          .map(([, v]) => v)
          .join(' ');

  const formatPlotValue = (val: number, plotId: string) => {
    if (isVolumeIndicatorType(ind.type) && plotId === 'vol') {
      if (Math.abs(val) >= 1_000_000) {
        return (val / 1_000_000).toFixed(2) + 'M';
      }
      if (Math.abs(val) >= 1_000) {
        return (val / 1_000).toFixed(2) + 'K';
      }
      return Math.round(val).toLocaleString();
    }
    return val.toFixed(effectivePrecision);
  };

  const showBg = chartSettings?.statusShowIndicatorBackground !== false;
  const rawBgOpacity = (chartSettings?.statusIndicatorBgOpacity ?? 50) / 100;
  const bgOpacity = Math.max(0, Math.min(1, rawBgOpacity));

  const bgStyle = useMemo(() => {
    if (!showBg || bgOpacity <= 0) return {};
    if (isLightCanvas) {
      return {
        backgroundColor: `rgba(255, 255, 255, ${bgOpacity})`,
        border: `1px solid rgba(0, 0, 0, ${Math.min(0.12, bgOpacity * 0.16)})`,
        boxShadow: bgOpacity > 0.15 ? '0 1px 3px rgba(0, 0, 0, 0.06)' : 'none',
      };
    }
    return {
      backgroundColor: `rgba(20, 24, 35, ${bgOpacity})`,
      border: `1px solid rgba(255, 255, 255, ${Math.min(0.15, bgOpacity * 0.2)})`,
      boxShadow: bgOpacity > 0.15 ? '0 1px 3px rgba(0, 0, 0, 0.25)' : 'none',
    };
  }, [showBg, bgOpacity, isLightCanvas]);

  return (
    <div
      key={ind.id}
      className={`group pointer-events-auto flex items-center gap-1.5 px-2 py-0.5 rounded transition-all w-fit text-[11px] font-sans ${
        isLightCanvas ? 'hover:bg-black/5' : 'hover:bg-white/10'
      }`}
      style={{
        color: textColor,
        fontSize: `${statusTextSize}px`,
        ...bgStyle,
      }}
    >
      {/* Color Indicator Swatch */}
      <span
        className="w-2 h-2 rounded-full shrink-0 shadow-xs"
        style={{ backgroundColor: primaryColor }}
      />

      {/* Title & Params */}
      {chartSettings?.statusShowIndicatorTitles !== false && (
        <span
          className={`font-semibold cursor-pointer hover:underline ${
            ind.visible ? '' : 'line-through opacity-60'
          }`}
          style={{
            color: ind.visible ? textColor : `${textColor}99`,
            fontSize: `${statusTextSize}px`,
          }}
          onClick={() => openIndicatorSettings(paneId, ind.id)}
        >
          {displayName}
        </span>
      )}
      {chartSettings?.statusShowIndicatorInputs !== false && ind.showInputsInStatusLine !== false && paramsSummary && (
        <span
          className="font-mono font-medium"
          style={{
            color: paramsColor,
            fontSize: `${Math.max(9, statusTextSize - 1)}px`,
          }}
        >
          {paramsSummary}
        </span>
      )}

      {/* Readout Values */}
      {chartSettings?.statusShowIndicatorValues !== false && ind.showValuesInStatusLine !== false && ind.visible && (
        <div
          className="flex items-center gap-1.5 font-mono tabular-nums font-semibold ml-1"
          style={{ fontSize: `${statusTextSize}px` }}
        >
          {Object.entries(values).map(([plotId, val]) => {
            if (val === null || val === undefined || isNaN(val)) return null;
            const isVolPlot = isVolumeIndicatorType(ind.type) && plotId === 'vol';
            const color = isVolPlot
              ? (ind.styles[plotId]?.colorUp || '#089981')
              : (ind.styles[plotId]?.color || primaryColor || textColor);
            return (
              <span key={plotId} style={{ color }}>
                {formatPlotValue(val, plotId)}
              </span>
            );
          })}
        </div>
      )}

      {/* Actions: hidden when not hovered (removes empty space); appears on hover */}
      <div
        className={`items-center gap-1 ${
          !ind.visible ? 'flex ml-1.5' : 'hidden group-hover:flex ml-1.5'
        }`}
        style={{ color: buttonColor }}
      >
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleIndicatorVisibility(paneId, ind.id);
          }}
          className={`p-0.5 rounded transition-colors cursor-pointer ${
            !ind.visible
              ? 'text-amber-500 hover:opacity-100'
              : isLightCanvas
              ? 'text-[#4b5563] hover:text-[#131722] hover:bg-black/10'
              : 'text-[#9ca3af] hover:text-white hover:bg-white/10'
          }`}
          title={ind.visible ? 'Hide indicator' : 'Show indicator'}
        >
          {ind.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            openIndicatorSettings(paneId, ind.id);
          }}
          className={`p-0.5 rounded transition-colors cursor-pointer ${
            !ind.visible ? 'hidden group-hover:block' : ''
          } ${
            isLightCanvas
              ? 'text-[#4b5563] hover:text-[#131722] hover:bg-black/10'
              : 'text-[#9ca3af] hover:text-white hover:bg-white/10'
          }`}
          title="Settings"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            removeIndicatorFromPane(paneId, ind.id);
          }}
          className={`p-0.5 rounded transition-colors cursor-pointer ${
            !ind.visible ? 'hidden group-hover:block' : ''
          } ${
            isLightCanvas
              ? 'text-[#4b5563] hover:text-[#f23645] hover:bg-red-500/10'
              : 'text-[#9ca3af] hover:text-[#f23645] hover:bg-red-500/15'
          }`}
          title="Remove"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

interface IndicatorLegendProps {
  paneId: string;
  values?: Record<string, Record<string, number | null>>;
  latestValues?: Record<string, Record<string, number | null>>;
  category?: IndicatorCategory;
  indicatorId?: string;
  precision: number;
}

export const IndicatorLegend: React.FC<IndicatorLegendProps> = ({
  paneId,
  values,
  latestValues,
  category,
  indicatorId,
  precision,
}) => {
  const indicatorsMap = useSyncStore((s) => s.indicators);
  const chartSettings = useSyncStore((s) => s.panes[paneId]?.settings || s.chartSettings);
  const updatePaneSettings = useSyncStore((s) => s.updatePaneSettings);

  const hideInDropdown = category === 'overlay' && chartSettings?.statusHideIndicatorsDropdown === true;
  const [dropdownOpen, setDropdownOpen] = useState(false);

  useEffect(() => {
    if (!hideInDropdown) {
      setDropdownOpen(false);
    }
  }, [hideInDropdown]);

  const isLightCanvas = useMemo(() => {
    return isLightColor(chartSettings?.canvasBgColor || '#131722');
  }, [chartSettings?.canvasBgColor]);

  const textColor = useMemo(() => {
    if (isLightCanvas) {
      return isLightColor(chartSettings?.scalesTextColor) ? '#131722' : (chartSettings?.scalesTextColor || '#131722');
    }
    return !isLightColor(chartSettings?.scalesTextColor) && chartSettings?.scalesTextColor === '#131722'
      ? '#f0f3fa'
      : (chartSettings?.scalesTextColor || '#f0f3fa');
  }, [isLightCanvas, chartSettings?.scalesTextColor]);

  const showBg = chartSettings?.statusShowIndicatorBackground !== false;
  const rawBgOpacity = (chartSettings?.statusIndicatorBgOpacity ?? 50) / 100;
  const bgOpacity = Math.max(0, Math.min(1, rawBgOpacity));

  const pillBgStyle = useMemo(() => {
    if (!showBg || bgOpacity <= 0) {
      return {
        backgroundColor: isLightCanvas ? 'rgba(255, 255, 255, 0.7)' : 'rgba(20, 24, 35, 0.7)',
        border: isLightCanvas ? '1px solid rgba(0, 0, 0, 0.1)' : '1px solid rgba(255, 255, 255, 0.12)',
      };
    }
    if (isLightCanvas) {
      return {
        backgroundColor: `rgba(255, 255, 255, ${bgOpacity})`,
        border: `1px solid rgba(0, 0, 0, ${Math.min(0.12, bgOpacity * 0.16)})`,
      };
    }
    return {
      backgroundColor: `rgba(20, 24, 35, ${bgOpacity})`,
      border: `1px solid rgba(255, 255, 255, ${Math.min(0.15, bgOpacity * 0.2)})`,
    };
  }, [showBg, bgOpacity, isLightCanvas]);

  const allIndicators = indicatorsMap[paneId] !== undefined
    ? indicatorsMap[paneId]
    : [createDefaultVolumeIndicator(paneId)];

  const indicators = allIndicators.filter((ind) => {
    if (indicatorId && ind.id !== indicatorId) return false;
    if (category && ind.category !== category) return false;
    return true;
  });

  if (indicators.length === 0) return null;

  const activeValues = values || latestValues || {};

  if (hideInDropdown) {
    return (
      <div className="flex flex-col items-start gap-1 text-[11px] font-sans select-none w-fit pointer-events-none">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDropdownOpen((prev) => !prev);
          }}
          className={`pointer-events-auto flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
            isLightCanvas ? 'hover:bg-black/5' : 'hover:bg-white/10'
          }`}
          style={{
            color: textColor,
            fontSize: `${chartSettings?.scalesTextSize || 11}px`,
            ...pillBgStyle,
          }}
          title={dropdownOpen ? 'Hide indicators list' : `Show indicators (${indicators.length})`}
        >
          <span className="font-mono font-semibold text-[10px] opacity-85">{indicators.length}</span>
          {dropdownOpen ? <ChevronUp className="w-3.5 h-3.5 opacity-80" /> : <ChevronDown className="w-3.5 h-3.5 opacity-80" />}
        </button>

        {dropdownOpen && (
          <div className="flex flex-col items-start gap-1 w-fit pointer-events-none">
            {indicators.map((ind) => (
              <IndicatorLegendItem
                key={ind.id}
                paneId={paneId}
                indicator={ind}
                values={activeValues[ind.id] || {}}
                precision={precision}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="group/legend flex flex-col items-start gap-1 text-[11px] font-sans select-none w-fit pointer-events-none">
      {indicators.map((ind) => (
        <IndicatorLegendItem
          key={ind.id}
          paneId={paneId}
          indicator={ind}
          values={activeValues[ind.id] || {}}
          precision={precision}
        />
      ))}
      {category === 'overlay' && indicators.length > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            updatePaneSettings(paneId, { statusHideIndicatorsDropdown: true }, true);
          }}
          className={`pointer-events-auto opacity-0 group-hover/legend:opacity-100 flex items-center gap-1 px-1.5 py-0.5 rounded transition-opacity cursor-pointer ${
            isLightCanvas ? 'hover:bg-black/5' : 'hover:bg-white/10'
          }`}
          style={{
            color: textColor,
            ...pillBgStyle,
          }}
          title="Collapse indicators into dropdown"
        >
          <ChevronUp className="w-3.5 h-3.5 opacity-80" />
        </button>
      )}
    </div>
  );
};
