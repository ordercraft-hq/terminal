import React, { useMemo } from 'react';
import {
  X,
  RotateCcw,
  Layers,
  CircleDot,
  Clock,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  useSyncStore,
  DEFAULT_HEATMAP_SETTINGS,
  type HeatmapSettings,
  type HeatmapPalettePreset,
  type HeatmapMarkerShape,
} from '../../../store/syncStore';
import { ColorPickerPopover } from '../../Common/ColorPickerPopover';
import { HeatmapIcon } from '../../TopToolbar/BarTypeIcons';
import { isChartTypeSupported } from '../../../utils/chartTypeSupport';

interface ToggleRowProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  rightSlot?: React.ReactNode;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, hint, checked, onChange, rightSlot }) => (
  <div className="flex items-center justify-between py-1 gap-2">
    <label className="flex items-center space-x-2 cursor-pointer flex-1 min-w-0">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-3.5 h-3.5 rounded border-[#434651] bg-[#161a25] text-[#2962ff] focus:ring-0 focus:ring-offset-0 cursor-pointer accent-[#00b4d8]"
      />
      <div className="flex flex-col min-w-0">
        <span className="text-xs text-[#d1d4dc] truncate">{label}</span>
        {hint && <span className="text-[10px] text-[#787b86] truncate">{hint}</span>}
      </div>
    </label>
    {rightSlot}
  </div>
);

interface SliderRowProps {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  unit = '',
  onChange,
}) => (
  <div className="space-y-1 py-0.5">
    <div className="flex items-center justify-between text-xs">
      <div className="flex flex-col">
        <span className="text-[#d1d4dc]">{label}</span>
        {hint && <span className="text-[10px] text-[#787b86]">{hint}</span>}
      </div>
      <span className="font-mono text-[11px] text-[#38bdf8] tabular-nums">
        {value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-1.5 bg-[#161a25] rounded-lg appearance-none cursor-pointer accent-[#00b4d8]"
    />
  </div>
);

const PALETTE_SWATCHES: Record<HeatmapPalettePreset, string[]> = {
  obsidian: ['#0b1322', '#17365d', '#541e4d', '#e91e63'],
  thermal: ['#070b1a', '#1d4ed8', '#f59e0b', '#fef08a'],
  viridis: ['#1b0c41', '#21908c', '#5dc963', '#fde725'],
  grayscale: ['#12151f', '#3b4254', '#8b95a8', '#f1f5f9'],
  custom: ['#0e1726', '#1d4f91', '#ff4081'],
};

export const HeatmapPanel: React.FC = () => {
  const toggleTab = useSyncStore((s) => s.toggleRightSidebarTab);
  const activePaneId = useSyncStore((s) => s.activePaneId || 'pane-1');
  const paneConfig = useSyncStore((s) => s.panes[activePaneId]);
  const fallbackSymbol = useSyncStore((s) => s.symbol);
  const fallbackChartType = useSyncStore((s) => s.chartType);
  const globalHeatmapSettings = useSyncStore((s) => s.heatmapSettings);

  const activeSymbol = paneConfig?.symbol || fallbackSymbol;
  const chartType = paneConfig?.chartType || fallbackChartType;
  const settings: HeatmapSettings = paneConfig?.heatmapSettings || globalHeatmapSettings;
  const isHeatmapActive = chartType === 'heatmap';

  const updatePaneHeatmapSettings = useSyncStore((s) => s.updatePaneHeatmapSettings);
  const resetHeatmapSettings = useSyncStore((s) => s.resetHeatmapSettings);
  const toggleHeatmapMode = useSyncStore((s) => s.toggleHeatmapMode);

  const setSettings = (partial: Partial<HeatmapSettings>) => {
    updatePaneHeatmapSettings(activePaneId, partial);
  };

  const heatmapSupport = useMemo(() => isChartTypeSupported(activeSymbol, 'heatmap'), [activeSymbol]);

  const applyPreset = (presetId: 'obsidian' | 'thermal' | 'scalp') => {
    if (presetId === 'obsidian') {
      setSettings({
        palette: 'obsidian',
        contrastPercent: 75,
        opacityPercent: 90,
        lowerCutoffPercent: 2,
        upperCutoffPercent: 92,
        extendDomLevels: true,
        showBidAskLines: true,
        markerOpacityPercent: 45,
      });
    } else if (presetId === 'thermal') {
      setSettings({
        palette: 'thermal',
        contrastPercent: 95,
        opacityPercent: 95,
        lowerCutoffPercent: 3,
        upperCutoffPercent: 90,
        extendDomLevels: true,
        showBidAskLines: true,
        markerOpacityPercent: 55,
      });
    } else {
      setSettings({
        palette: 'viridis',
        contrastPercent: 85,
        opacityPercent: 92,
        lowerCutoffPercent: 5,
        upperCutoffPercent: 88,
        extendDomLevels: true,
        showCurrentBookHistogram: true,
        markerOpacityPercent: 50,
      });
    }
  };

  const activeSubTab = settings.activeSubTab || 'liquidity';

  return (
    <div className="flex flex-col h-full bg-[#1e222d] text-[#d1d4dc] select-none overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#2a2e39] bg-[#181b27] shrink-0">
        <div className="flex items-center space-x-2 min-w-0">
          <HeatmapIcon size={16} className="text-[#38bdf8] shrink-0" />
          <span className="font-semibold text-[13px] tracking-wide text-white truncate">
            L2 Depth Heatmap
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#2a2e39] text-[#9ca3af] truncate max-w-[95px]">
            {activeSymbol.split(':').pop() || activeSymbol}
          </span>
        </div>
        <div className="flex items-center space-x-1 shrink-0">
          <button
            onClick={() => resetHeatmapSettings(activePaneId)}
            className="p-1 rounded hover:bg-[#2a2e39] text-[#787b86] hover:text-white transition cursor-pointer"
            title="Reset Heatmap Settings to Defaults"
          >
            <RotateCcw size={13} />
          </button>
          <button
            onClick={() => toggleTab('heatmap')}
            className="p-1 rounded hover:bg-[#2a2e39] text-[#787b86] hover:text-white transition cursor-pointer"
            title="Close Panel"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Mode Switch + Quick Style Presets */}
      <div className="p-3 border-b border-[#2a2e39] space-y-2.5 bg-[#1a1e29] shrink-0">
        {!heatmapSupport.supported && (
          <div className="p-2 rounded bg-[#7b2cbf]/15 border border-[#7b2cbf]/40 text-[11px] text-[#e0aaff] leading-snug">
            <strong>{heatmapSupport.providerDisplay}</strong> provides L1 OHLC candles only. Switch the active pane to an L2 feed (e.g. <strong>DATABRIDGE</strong>) to stream L2 heatmap depth.
          </div>
        )}

        <div className="flex items-center justify-between bg-[#161a25] border border-[#2a2e39] rounded-md px-2.5 py-2">
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-white">Enable Heatmap View</span>
            <span className="text-[10px] text-[#787b86]">
              {isHeatmapActive
                ? 'Active on selected pane (timeframes locked)'
                : 'Switches active pane to continuous L2 depth'}
            </span>
          </div>
          <button
            disabled={!heatmapSupport.supported}
            onClick={() => toggleHeatmapMode(activePaneId)}
            className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer ${
              !heatmapSupport.supported
                ? 'bg-[#2a2e39] opacity-40 cursor-not-allowed'
                : isHeatmapActive
                ? 'bg-[#00b4d8]'
                : 'bg-[#363a45] hover:bg-[#434651]'
            }`}
            aria-label="Toggle L2 Heatmap Mode"
          >
            <span
              className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                isHeatmapActive ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* One-Click Style Presets */}
        <div className="space-y-1">
          <div className="flex items-center space-x-1 text-[10px] uppercase tracking-wider font-semibold text-[#787b86]">
            <Sparkles size={11} className="text-[#38bdf8]" />
            <span>Quick Themes</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              onClick={() => applyPreset('obsidian')}
              className={`px-2 py-1 rounded text-[11px] border transition cursor-pointer ${
                settings.palette === 'obsidian'
                  ? 'bg-[#2962ff]/20 border-[#2962ff] text-white font-medium'
                  : 'bg-[#161a25] border-[#2a2e39] text-[#9ca3af] hover:border-[#434651] hover:text-white'
              }`}
            >
              Obsidian
            </button>
            <button
              onClick={() => applyPreset('thermal')}
              className={`px-2 py-1 rounded text-[11px] border transition cursor-pointer ${
                settings.palette === 'thermal'
                  ? 'bg-[#f59e0b]/20 border-[#f59e0b] text-white font-medium'
                  : 'bg-[#161a25] border-[#2a2e39] text-[#9ca3af] hover:border-[#434651] hover:text-white'
              }`}
            >
              Thermal
            </button>
            <button
              onClick={() => applyPreset('scalp')}
              className={`px-2 py-1 rounded text-[11px] border transition cursor-pointer ${
                settings.palette === 'viridis'
                  ? 'bg-[#089981]/20 border-[#089981] text-white font-medium'
                  : 'bg-[#161a25] border-[#2a2e39] text-[#9ca3af] hover:border-[#434651] hover:text-white'
              }`}
            >
              Clean Scalp
            </button>
          </div>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="grid grid-cols-3 border-b border-[#2a2e39] bg-[#181b27] text-[11px] font-medium shrink-0">
        <button
          onClick={() => setSettings({ activeSubTab: 'liquidity' })}
          className={`flex items-center justify-center space-x-1 py-2 border-b-2 transition cursor-pointer ${
            activeSubTab === 'liquidity'
              ? 'border-[#00b4d8] text-[#38bdf8] bg-[#1e222d]'
              : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
          }`}
        >
          <Layers size={12} />
          <span>Liquidity</span>
        </button>
        <button
          onClick={() => setSettings({ activeSubTab: 'trades' })}
          className={`flex items-center justify-center space-x-1 py-2 border-b-2 transition cursor-pointer ${
            activeSubTab === 'trades'
              ? 'border-[#00b4d8] text-[#38bdf8] bg-[#1e222d]'
              : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
          }`}
        >
          <CircleDot size={12} />
          <span>Trades</span>
        </button>
        <button
          onClick={() => setSettings({ activeSubTab: 'display' })}
          className={`flex items-center justify-center space-x-1 py-2 border-b-2 transition cursor-pointer ${
            activeSubTab === 'display'
              ? 'border-[#00b4d8] text-[#38bdf8] bg-[#1e222d]'
              : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
          }`}
        >
          <Clock size={12} />
          <span>Display</span>
        </button>
      </div>

      {/* Scrollable Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {activeSubTab === 'liquidity' && (
          <>
            {/* Layers Section */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#787b86]">
                Order Book Layers
              </div>
              <ToggleRow
                label="Show Heatmap Bands"
                hint="Historical Level 2 liquidity over time"
                checked={settings.showDomLevels}
                onChange={(v) => setSettings({ showDomLevels: v })}
              />
              <ToggleRow
                label="Extend Current Book Right"
                hint="Project live resting levels into future gap"
                checked={settings.extendDomLevels}
                onChange={(v) => setSettings({ extendDomLevels: v })}
              />
              <ToggleRow
                label="Right-Edge Book Histogram"
                hint="Live resting bid/ask volume ladder"
                checked={settings.showCurrentBookHistogram}
                onChange={(v) => setSettings({ showCurrentBookHistogram: v })}
              />
              <ToggleRow
                label="Show Best Bid / Ask Line"
                checked={settings.showBidAskLines}
                onChange={(v) => setSettings({ showBidAskLines: v })}
                rightSlot={
                  settings.showBidAskLines ? (
                    <div className="flex items-center space-x-1.5 shrink-0">
                      <ColorPickerPopover
                        color={settings.bidLineColor}
                        onChange={(c) => setSettings({ bidLineColor: c })}
                      />
                      <ColorPickerPopover
                        color={settings.askLineColor}
                        onChange={(c) => setSettings({ askLineColor: c })}
                      />
                    </div>
                  ) : null
                }
              />
              <ToggleRow
                label="Show Last Price Line"
                hint="Execution price trace & axis tag"
                checked={settings.showLastPriceLine ?? true}
                onChange={(v) => setSettings({ showLastPriceLine: v })}
                rightSlot={
                  (settings.showLastPriceLine ?? true) ? (
                    <ColorPickerPopover
                      color={settings.lastPriceColor || '#38bdf8'}
                      onChange={(c) => setSettings({ lastPriceColor: c })}
                    />
                  ) : null
                }
              />
            </div>

            <div className="h-[1px] bg-[#2a2e39]" />

            {/* Coloring & Brightness */}
            <div className="space-y-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#787b86]">
                Coloring & Intensity
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#d1d4dc]">Palette</span>
                <div className="flex items-center space-x-2">
                  <div className="flex items-center rounded overflow-hidden border border-[#2a2e39] h-4">
                    {(settings.palette === 'custom'
                      ? [settings.customLowColor, settings.customMidColor, settings.customHighColor]
                      : (PALETTE_SWATCHES[settings.palette] || PALETTE_SWATCHES.obsidian)
                    ).map((sw, idx) => (
                      <span key={idx} className="w-3 h-full" style={{ backgroundColor: sw }} />
                    ))}
                  </div>
                  <select
                    value={settings.palette}
                    onChange={(e) => setSettings({ palette: e.target.value as HeatmapPalettePreset })}
                    className="bg-[#161a25] border border-[#2a2e39] rounded px-2 py-1 text-xs text-[#d1d4dc] focus:outline-none focus:border-[#00b4d8]"
                  >
                    <option value="obsidian">Obsidian Dark</option>
                    <option value="thermal">Deep Thermal</option>
                    <option value="viridis">Viridis (Scalp)</option>
                    <option value="grayscale">Monochrome</option>
                    <option value="custom">Custom Gradient</option>
                  </select>
                </div>
              </div>

              {settings.palette === 'custom' && (
                <div className="grid grid-cols-3 gap-2 bg-[#161a25] p-2 rounded border border-[#2a2e39]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#787b86]">Low</span>
                    <ColorPickerPopover
                      color={settings.customLowColor}
                      onChange={(c) => setSettings({ customLowColor: c })}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#787b86]">Mid</span>
                    <ColorPickerPopover
                      color={settings.customMidColor}
                      onChange={(c) => setSettings({ customMidColor: c })}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#787b86]">High</span>
                    <ColorPickerPopover
                      color={settings.customHighColor}
                      onChange={(c) => setSettings({ customHighColor: c })}
                    />
                  </div>
                </div>
              )}

              <SliderRow
                label="Contrast (Brightness)"
                value={settings.contrastPercent}
                min={10}
                max={200}
                step={5}
                unit="%"
                onChange={(v) => setSettings({ contrastPercent: v })}
              />

              <SliderRow
                label="Band Opacity"
                value={settings.opacityPercent}
                min={10}
                max={100}
                step={5}
                unit="%"
                onChange={(v) => setSettings({ opacityPercent: v })}
              />
            </div>

            <div className="h-[1px] bg-[#2a2e39]" />

            {/* Simplified Size Filter & Cut-Offs */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#787b86]">
                  Liquidity Scaling & Cut-Offs
                </span>
                <div className="flex rounded bg-[#161a25] p-0.5 border border-[#2a2e39] text-[10px]">
                  <button
                    onClick={() => setSettings({ scalingMode: 'auto' })}
                    className={`px-2 py-0.5 rounded cursor-pointer transition ${
                      settings.scalingMode === 'auto'
                        ? 'bg-[#2962ff] text-white font-semibold'
                        : 'text-[#787b86] hover:text-white'
                    }`}
                  >
                    Auto
                  </button>
                  <button
                    onClick={() => setSettings({ scalingMode: 'manual' })}
                    className={`px-2 py-0.5 rounded cursor-pointer transition ${
                      settings.scalingMode === 'manual'
                        ? 'bg-[#2962ff] text-white font-semibold'
                        : 'text-[#787b86] hover:text-white'
                    }`}
                  >
                    Manual
                  </button>
                </div>
              </div>

              {settings.scalingMode === 'manual' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#d1d4dc]">Max Level Size</span>
                  <input
                    type="number"
                    min={1}
                    step={10}
                    value={settings.manualMaxDepthSize}
                    onChange={(e) =>
                      setSettings({
                        manualMaxDepthSize: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-28 bg-[#161a25] border border-[#2a2e39] rounded px-2 py-1 text-xs font-mono text-right text-white focus:outline-none focus:border-[#00b4d8]"
                  />
                </div>
              )}

              <SliderRow
                label="Noise Floor (Lower Cut-off)"
                hint="Hides weak small orders below this percentile"
                value={settings.lowerCutoffPercent}
                min={0}
                max={90}
                step={1}
                unit="%"
                onChange={(v) =>
                  setSettings({
                    lowerCutoffPercent: v,
                    upperCutoffPercent: Math.max(settings.upperCutoffPercent, v + 5),
                  })
                }
              />

              <SliderRow
                label="Outlier Clip (Upper Cut-off)"
                hint="Caps huge outlier walls so normal levels stay bright"
                value={settings.upperCutoffPercent}
                min={10}
                max={100}
                step={1}
                unit="%"
                onChange={(v) =>
                  setSettings({
                    upperCutoffPercent: v,
                    lowerCutoffPercent: Math.min(settings.lowerCutoffPercent, v - 5),
                  })
                }
              />
            </div>

            <div className="h-[1px] bg-[#2a2e39]" />

            {/* Book Granularity */}
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#787b86]">
                Book Granularity
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col">
                  <span className="text-xs text-[#d1d4dc]">DOM Levels Count</span>
                  <span className="text-[10px] text-[#787b86]">Price levels rendered per side</span>
                </div>
                <input
                  type="number"
                  min={20}
                  max={1000}
                  step={50}
                  value={settings.domLevelsCount}
                  onChange={(e) =>
                    setSettings({
                      domLevelsCount: Math.max(20, Math.min(1000, Number(e.target.value) || 250)),
                    })
                  }
                  className="w-24 bg-[#161a25] border border-[#2a2e39] rounded px-2 py-1 text-xs font-mono text-right text-white focus:outline-none focus:border-[#00b4d8]"
                />
              </div>

              <ToggleRow
                label="Custom Tick Aggregation"
                hint="Combine thin ticks into wider price bands"
                checked={settings.useCustomTickSize}
                onChange={(v) => setSettings({ useCustomTickSize: v })}
                rightSlot={
                  settings.useCustomTickSize ? (
                    <input
                      type="number"
                      min={0.0001}
                      step={0.25}
                      value={settings.customTickSize}
                      onChange={(e) =>
                        setSettings({
                          customTickSize: Math.max(0.0001, Number(e.target.value) || 1),
                        })
                      }
                      className="w-20 bg-[#161a25] border border-[#2a2e39] rounded px-2 py-1 text-xs font-mono text-right text-white focus:outline-none focus:border-[#00b4d8]"
                    />
                  ) : null
                }
              />
            </div>
          </>
        )}

        {activeSubTab === 'trades' && (
          <>
            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#787b86]">
                Execution Bubbles
              </div>
              <ToggleRow
                label="Show Trade Bubbles"
                hint="Plot market orders hitting Bid/Ask"
                checked={settings.showTrades}
                onChange={(v) => setSettings({ showTrades: v })}
              />

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex flex-col">
                  <span className="text-xs text-[#d1d4dc]">Minimum Trade Size</span>
                  <span className="text-[10px] text-[#787b86]">Filter smaller prints below threshold</span>
                </div>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={settings.minTradeSize}
                  onChange={(e) =>
                    setSettings({ minTradeSize: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-24 bg-[#161a25] border border-[#2a2e39] rounded px-2 py-1 text-xs font-mono text-right text-white focus:outline-none focus:border-[#00b4d8]"
                />
              </div>
            </div>

            <div className="h-[1px] bg-[#2a2e39]" />

            <div className="space-y-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#787b86]">
                Size & Shape
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#d1d4dc]">Marker Shape</span>
                <select
                  value={settings.markerShape}
                  onChange={(e) =>
                    setSettings({ markerShape: e.target.value as HeatmapMarkerShape })
                  }
                  className="bg-[#161a25] border border-[#2a2e39] rounded px-2 py-1 text-xs text-[#d1d4dc] focus:outline-none focus:border-[#00b4d8]"
                >
                  <option value="circle">Circle</option>
                  <option value="square">Square</option>
                  <option value="diamond">Diamond</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#d1d4dc]">Bubble Sizing</span>
                <select
                  value={settings.markerSizingMode}
                  onChange={(e) =>
                    setSettings({ markerSizingMode: e.target.value as 'volume' | 'fixed' })
                  }
                  className="bg-[#161a25] border border-[#2a2e39] rounded px-2 py-1 text-xs text-[#d1d4dc] focus:outline-none focus:border-[#00b4d8]"
                >
                  <option value="volume">Scale by Trade Size</option>
                  <option value="fixed">Uniform Size</option>
                </select>
              </div>

              <SliderRow
                label="Max Marker Size"
                value={settings.maxMarkerSizePx}
                min={12}
                max={120}
                step={2}
                unit=" px"
                onChange={(v) => setSettings({ maxMarkerSizePx: v })}
              />

              <SliderRow
                label="Marker Opacity"
                value={settings.markerOpacityPercent}
                min={10}
                max={100}
                step={5}
                unit="%"
                onChange={(v) => setSettings({ markerOpacityPercent: v })}
              />

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#d1d4dc]">Max Trade Scaling</span>
                <div className="flex rounded bg-[#161a25] p-0.5 border border-[#2a2e39] text-[10px]">
                  <button
                    onClick={() => setSettings({ maxTradeSizeMode: 'auto' })}
                    className={`px-2 py-0.5 rounded cursor-pointer transition ${
                      settings.maxTradeSizeMode === 'auto'
                        ? 'bg-[#2962ff] text-white font-semibold'
                        : 'text-[#787b86] hover:text-white'
                    }`}
                  >
                    Auto
                  </button>
                  <button
                    onClick={() => setSettings({ maxTradeSizeMode: 'manual' })}
                    className={`px-2 py-0.5 rounded cursor-pointer transition ${
                      settings.maxTradeSizeMode === 'manual'
                        ? 'bg-[#2962ff] text-white font-semibold'
                        : 'text-[#787b86] hover:text-white'
                    }`}
                  >
                    Manual
                  </button>
                </div>
              </div>

              {settings.maxTradeSizeMode === 'manual' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#d1d4dc]">Max Trade Volume</span>
                  <input
                    type="number"
                    min={1}
                    step={10}
                    value={settings.manualMaxTradeSize}
                    onChange={(e) =>
                      setSettings({
                        manualMaxTradeSize: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-24 bg-[#161a25] border border-[#2a2e39] rounded px-2 py-1 text-xs font-mono text-right text-white focus:outline-none focus:border-[#00b4d8]"
                  />
                </div>
              )}
            </div>

            <div className="h-[1px] bg-[#2a2e39]" />

            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#787b86]">
                Aggressor Colors
              </div>
              <div className="flex items-center justify-between py-0.5">
                <span className="text-xs text-[#d1d4dc]">Buy (Fill / Border)</span>
                <div className="flex items-center space-x-1.5">
                  <ColorPickerPopover
                    color={settings.buyColor}
                    onChange={(c) => setSettings({ buyColor: c })}
                  />
                  <ColorPickerPopover
                    color={settings.buyBorderColor}
                    onChange={(c) => setSettings({ buyBorderColor: c })}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between py-0.5">
                <span className="text-xs text-[#d1d4dc]">Sell (Fill / Border)</span>
                <div className="flex items-center space-x-1.5">
                  <ColorPickerPopover
                    color={settings.sellColor}
                    onChange={(c) => setSettings({ sellColor: c })}
                  />
                  <ColorPickerPopover
                    color={settings.sellBorderColor}
                    onChange={(c) => setSettings({ sellBorderColor: c })}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between py-0.5">
                <span className="text-xs text-[#d1d4dc]">Unclassified Print</span>
                <ColorPickerPopover
                  color={settings.unknownColor}
                  onChange={(c) => setSettings({ unknownColor: c })}
                />
              </div>
            </div>
          </>
        )}

        {activeSubTab === 'display' && (
          <>
            <div className="space-y-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#787b86]">
                History Depth
              </div>
              <p className="text-[11px] text-[#787b86] leading-snug">
                Controls how far back L2 depth snapshots and trade bubbles are kept in memory for this pane.
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: '15m', sec: 900 },
                  { label: '30m', sec: 1800 },
                  { label: '1h', sec: 3600 },
                  { label: '2h', sec: 7200 },
                ].map((opt) => (
                  <button
                    key={opt.sec}
                    onClick={() => setSettings({ historyDepthSec: opt.sec })}
                    className={`py-1.5 rounded text-xs font-mono border transition cursor-pointer ${
                      settings.historyDepthSec === opt.sec
                        ? 'bg-[#2962ff] border-[#2962ff] text-white font-semibold'
                        : 'bg-[#161a25] border-[#2a2e39] text-[#9ca3af] hover:border-[#434651] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[1px] bg-[#2a2e39]" />

            <div className="space-y-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#787b86]">
                Time Column Resolution
              </div>
              <p className="text-[11px] text-[#787b86] leading-snug">
                Time width of each historical depth column. Smaller steps show faster book shifts; wider steps show calmer bands.
              </p>
              <div className="grid grid-cols-5 gap-1">
                {([100, 250, 500, 1000, 2000] as const).map((ms) => (
                  <button
                    key={ms}
                    onClick={() => setSettings({ columnStepMs: ms })}
                    className={`py-1.5 rounded text-[11px] font-mono border transition cursor-pointer ${
                      settings.columnStepMs === ms
                        ? 'bg-[#00b4d8]/25 border-[#00b4d8] text-[#38bdf8] font-semibold'
                        : 'bg-[#161a25] border-[#2a2e39] text-[#9ca3af] hover:border-[#434651] hover:text-white'
                    }`}
                  >
                    {ms >= 1000 ? `${ms / 1000}s` : `${ms}ms`}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[1px] bg-[#2a2e39]" />

            <div className="space-y-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#787b86]">
                Vertical Time Separators
              </div>
              <p className="text-[11px] text-[#787b86] leading-snug">
                Spacing between vertical dashed time grid lines on the heatmap chart.
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { label: 'Auto', sec: 0 },
                  { label: '10s', sec: 10 },
                  { label: '30s', sec: 30 },
                  { label: '1m', sec: 60 },
                  { label: '5m', sec: 300 },
                  { label: '15m', sec: 900 },
                ] as const).map((opt) => (
                  <button
                    key={opt.sec}
                    onClick={() => setSettings({ timeGridStepSec: opt.sec })}
                    className={`py-1.5 rounded text-[11px] font-mono border transition cursor-pointer ${
                      (settings.timeGridStepSec ?? 60) === opt.sec
                        ? 'bg-[#2962ff] border-[#2962ff] text-white font-semibold'
                        : 'bg-[#161a25] border-[#2a2e39] text-[#9ca3af] hover:border-[#434651] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-[1px] bg-[#2a2e39]" />

            <div className="bg-[#161a25] border border-[#2a2e39] rounded-md p-2.5 space-y-1.5">
              <div className="flex items-center space-x-1.5 text-[11px] font-semibold text-[#d1d4dc]">
                <SlidersHorizontal size={12} className="text-[#38bdf8]" />
                <span>Navigation Shortcuts</span>
              </div>
              <ul className="text-[11px] text-[#787b86] space-y-1">
                <li>• <strong>Scroll Wheel</strong>: Zoom time axis</li>
                <li>• <strong>Drag Price Scale</strong> or <strong>Ctrl + Wheel</strong>: Zoom prices</li>
                <li>• <strong>Drag Chart</strong>: Pan freely across history</li>
                <li>• <strong>Alt + R</strong> or <strong>Double-Click Scale</strong>: Snap to live</li>
              </ul>
              <button
                onClick={() => setSettings({ ...DEFAULT_HEATMAP_SETTINGS })}
                className="w-full mt-2 py-1 rounded bg-[#2a2e39] hover:bg-[#363a45] text-[11px] text-[#d1d4dc] transition cursor-pointer"
              >
                Restore All Defaults
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
