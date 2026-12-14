import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Sparkles,
  ChevronDown,
  Star,
  LayoutGrid,
  Camera,
  Download,
  Copy,
  Check,
  Undo2,
  Redo2,
  Code,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useSyncStore } from '../../store/syncStore';
import { transport } from '../../transport/client';
import { LayoutSelectorPopover } from './LayoutSelectorPopover';
import {
  isTimeframeSupported,
  getTimeframeSortOrder,
  isRangeTimeframe,
} from '../../utils/timeframeSupport';
import { isChartTypeSupported } from '../../utils/chartTypeSupport';
import { captureChartSnapshot } from '../../utils/snapshot';
import { BarTypeIcon, HeatmapIcon, BAR_TYPE_CATEGORIES } from './BarTypeIcons';
import { WorkspaceLayoutMenu } from './WorkspaceLayoutMenu';

interface TimeframeCategory {
  category: string;
  items: { value: string; label: string }[];
}

const ALL_TIMEFRAME_CATEGORIES: TimeframeCategory[] = [
  {
    category: 'SECONDS',
    items: [
      { value: '1s', label: '1 second' },
      { value: '5s', label: '5 seconds' },
      { value: '10s', label: '10 seconds' },
      { value: '15s', label: '15 seconds' },
      { value: '30s', label: '30 seconds' },
    ],
  },
  {
    category: 'MINUTES',
    items: [
      { value: '1m', label: '1 minute' },
      { value: '2m', label: '2 minutes' },
      { value: '3m', label: '3 minutes' },
      { value: '4m', label: '4 minutes' },
      { value: '5m', label: '5 minutes' },
      { value: '10m', label: '10 minutes' },
      { value: '15m', label: '15 minutes' },
      { value: '30m', label: '30 minutes' },
      { value: '45m', label: '45 minutes' },
    ],
  },
  {
    category: 'HOURS',
    items: [
      { value: '1h', label: '1 hour' },
      { value: '2h', label: '2 hours' },
      { value: '3h', label: '3 hours' },
      { value: '4h', label: '4 hours' },
      { value: '6h', label: '6 hours' },
      { value: '8h', label: '8 hours' },
      { value: '12h', label: '12 hours' },
    ],
  },
  {
    category: 'DAYS / WEEKS / MONTHS',
    items: [
      { value: '1D', label: '1 day' },
      { value: '1W', label: '1 week' },
      { value: '1M', label: '1 month' },
    ],
  },
  {
    category: 'RANGE (L2 TICKS)',
    items: [
      { value: '10R', label: '10 Range' },
      { value: '20R', label: '20 Range' },
      { value: '40R', label: '40 Range' },
      { value: '50R', label: '50 Range' },
      { value: '100R', label: '100 Range' },
    ],
  },
];

export const TopToolbar: React.FC = () => {
  const {
    symbol,
    timeframe,
    setTimeframe,
    setChartType,
    toggleHeatmapMode,
    openCommandPalette,
    layoutName,
    layoutType,
    openLayoutModal,
    openChartSettings,
    pinnedTimeframes,
    togglePinTimeframe,
    pinnedChartTypes,
    togglePinChartType,
    isFullscreen,
    setIsFullscreen,
    saveCurrentLayout,
  } = useSyncStore(
    useShallow((s) => ({
      symbol: s.symbol,
      timeframe: s.timeframe,
      setTimeframe: s.setTimeframe,
      setChartType: s.setChartType,
      toggleHeatmapMode: s.toggleHeatmapMode,
      openCommandPalette: s.openCommandPalette,
      layoutName: s.layoutName,
      layoutType: s.layoutType,
      openLayoutModal: s.openLayoutModal,
      openChartSettings: s.openChartSettings,
      pinnedTimeframes: s.pinnedTimeframes,
      togglePinTimeframe: s.togglePinTimeframe,
      pinnedChartTypes: s.pinnedChartTypes,
      togglePinChartType: s.togglePinChartType,
      isFullscreen: s.isFullscreen,
      setIsFullscreen: s.setIsFullscreen,
      saveCurrentLayout: s.saveCurrentLayout,
    }))
  );

  const [isTfDropdownOpen, setIsTfDropdownOpen] = useState(false);
  const [isBarTypeDropdownOpen, setIsBarTypeDropdownOpen] = useState(false);
  const [isLayoutPopoverOpen, setIsLayoutPopoverOpen] = useState(false);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number } | null>(null);
  const [barTypeDropdownPos, setBarTypeDropdownPos] = useState<{ top: number; left: number } | null>(null);
  const barTypeBtnRef = useRef<HTMLButtonElement | null>(null);

  // Chart Snapshot menu & actions
  const [isSnapshotMenuOpen, setIsSnapshotMenuOpen] = useState(false);
  const [snapshotFeedback, setSnapshotFeedback] = useState<string | null>(null);
  const [layoutFeedback, setLayoutFeedback] = useState<string | null>(null);
  const snapshotBtnRef = useRef<HTMLButtonElement | null>(null);
  const snapshotTimerRef = useRef<number | null>(null);
  const layoutTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (snapshotTimerRef.current !== null) window.clearTimeout(snapshotTimerRef.current);
      if (layoutTimerRef.current !== null) window.clearTimeout(layoutTimerRef.current);
    };
  }, []);

  const currentSymbol = useSyncStore((s) => (s.activePaneId && s.panes[s.activePaneId]?.symbol) || s.symbol);
  const currentTimeframe = useSyncStore((s) => (s.activePaneId && s.panes[s.activePaneId]?.timeframe) || s.timeframe);
  const currentChartType = useSyncStore((s) => (s.activePaneId && s.panes[s.activePaneId]?.chartType) || s.chartType);
  const activePaneId = useSyncStore((s) => s.activePaneId || 'pane-1');
  const isHeatmapActive = currentChartType === 'heatmap';
  const heatmapSupport = isChartTypeSupported(currentSymbol, 'heatmap');
  const openIndicatorsModal = useSyncStore((s) => s.openIndicatorsModal);
  const isBottomDrawerOpen = useSyncStore((s) => s.isBottomDrawerOpen);
  const toggleBottomDrawer = useSyncStore((s) => s.toggleBottomDrawer);

  const canUndo = useSyncStore((s) => s.canUndo);
  const canRedo = useSyncStore((s) => s.canRedo);
  const undoDescription = useSyncStore((s) => s.undoDescription);
  const redoDescription = useSyncStore((s) => s.redoDescription);
  const undo = useSyncStore((s) => s.undo);
  const redo = useSyncStore((s) => s.redo);

  const handleToggleBarTypeDropdown = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isBarTypeDropdownOpen) {
      setIsBarTypeDropdownOpen(false);
      return;
    }
    if (barTypeBtnRef.current) {
      const rect = barTypeBtnRef.current.getBoundingClientRect();
      setBarTypeDropdownPos({
        top: rect.bottom + 4,
        left: rect.left,
      });
      setIsBarTypeDropdownOpen(true);
      setIsTfDropdownOpen(false);
      setIsSnapshotMenuOpen(false);
      setIsLayoutPopoverOpen(false);
    }
  };

  const showSnapshotToast = useCallback((msg: string) => {
    setSnapshotFeedback(msg);
    if (snapshotTimerRef.current !== null) window.clearTimeout(snapshotTimerRef.current);
    snapshotTimerRef.current = window.setTimeout(() => {
      setSnapshotFeedback(null);
      snapshotTimerRef.current = null;
    }, 2500);
  }, []);

  const handleDownloadSnapshot = useCallback(async () => {
    setIsSnapshotMenuOpen(false);
    const success = await captureChartSnapshot(currentSymbol, currentTimeframe, 'download');
    if (success) {
      showSnapshotToast('Image downloaded!');
    }
  }, [currentSymbol, currentTimeframe, showSnapshotToast]);

  const handleCopySnapshot = useCallback(async () => {
    setIsSnapshotMenuOpen(false);
    const success = await captureChartSnapshot(currentSymbol, currentTimeframe, 'copy');
    if (success) {
      showSnapshotToast('Image copied to clipboard!');
    } else {
      showSnapshotToast('Failed to copy');
    }
  }, [currentSymbol, currentTimeframe, showSnapshotToast]);

  const tfBtnRef = useRef<HTMLButtonElement | null>(null);
  const gridBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const handleFsChange = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        mozFullScreenElement?: Element | null;
      };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, [setIsFullscreen]);

  const showLayoutToast = useCallback((msg: string, durationMs: number) => {
    setLayoutFeedback(msg);
    if (layoutTimerRef.current !== null) window.clearTimeout(layoutTimerRef.current);
    layoutTimerRef.current = window.setTimeout(() => {
      setLayoutFeedback(null);
      layoutTimerRef.current = null;
    }, durationMs);
  }, []);

  const handleSave = useCallback(async () => {
    try {
      await saveCurrentLayout();
      showLayoutToast(`Layout "${layoutName || 'Workspace'}" saved!`, 2500);
    } catch (e) {
      console.error('Failed to save layout:', e);
      showLayoutToast('Failed to save layout', 3000);
    }
  }, [saveCurrentLayout, layoutName, showLayoutToast]);

  // Global Keyboard Shortcuts (Capture Phase)
  // Ctrl+S (Save layout), Ctrl+O (Open layout modal), Ctrl+Alt+S (Download snapshot), Ctrl+Shift+S (Copy snapshot)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isInput =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.isContentEditable;

      const isS = e.key.toLowerCase() === 's' || e.code === 'KeyS';
      const isO = e.key.toLowerCase() === 'o' || e.code === 'KeyO';

      // 1. Save layout: Ctrl+S or Cmd+S
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && isS) {
        e.preventDefault();
        e.stopPropagation();
        handleSave();
        return;
      }

      // If user is currently typing inside an input field or textarea, do not trigger other shortcuts
      if (isInput) return;

      // 2. Open layouts modal: Ctrl+O or Cmd+O
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && isO) {
        e.preventDefault();
        e.stopPropagation();
        openLayoutModal();
        return;
      }

      // 3. Download snapshot: Ctrl+Alt+S
      if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && isS) {
        e.preventDefault();
        e.stopPropagation();
        handleDownloadSnapshot();
        return;
      }

      // 4. Copy snapshot: Ctrl+Shift+S
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && isS) {
        e.preventDefault();
        e.stopPropagation();
        handleCopySnapshot();
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [handleSave, openLayoutModal, handleDownloadSnapshot, handleCopySnapshot]);

  const handleToggleFullscreen = async () => {
    try {
      const active = await transport.toggleFullscreen();
      setIsFullscreen(active);
    } catch (err) {
      console.warn('Fullscreen toggle failed:', err);
      setIsFullscreen(!isFullscreen);
    }
  };

  const handleToggleDropdown = () => {
    if (isTfDropdownOpen) {
      setIsTfDropdownOpen(false);
    } else {
      if (tfBtnRef.current) {
        const rect = tfBtnRef.current.getBoundingClientRect();
        setDropdownPos({ top: rect.bottom + 4, left: rect.left });
      }
      setIsTfDropdownOpen(true);
    }
  };

  // Determine if active timeframe is in pinned list; if not, show it as extra in sorted order
  const displayedTimeframes = [...pinnedTimeframes];
  if (!displayedTimeframes.includes(timeframe)) {
    displayedTimeframes.push(timeframe);
  }
  displayedTimeframes.sort((a, b) => getTimeframeSortOrder(a) - getTimeframeSortOrder(b));

  return (
    <div className="relative z-[60] h-10 w-full bg-[#131722] border-b border-[#2a2e39] flex items-center justify-between px-2 text-xs text-[#d1d4dc] select-none">
      {/* Left section: Symbol & Timeframe */}
      <div className="flex items-center space-x-1.5">
        {/* Fullscreen Brand Logo */}
        {isFullscreen && (
          <div className="flex items-center space-x-2 pr-1.5">
            <img
              src="/logo.png"
              alt="ORDERCRAFT Logo"
              className="w-5 h-5 rounded-[4px] object-contain shadow-[0_0_8px_rgba(41,98,255,0.4)]"
            />
            <span className="text-xs font-bold tracking-tight text-white hidden sm:inline">ORDERCRAFT</span>
            <div className="h-4 w-[1px] bg-[#2a2e39] mx-0.5" />
          </div>
        )}

        {/* Symbol Search Trigger Button */}
        <button
          onClick={() => openCommandPalette()}
          className="flex items-center space-x-2 px-2.5 py-1.5 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#2a2e39] font-semibold text-white transition-colors cursor-pointer"
          title="Search Symbol (Cmd/Ctrl + K)"
        >
          <Search size={13} className="text-[#2962ff]" />
          <span>{symbol}</span>
        </button>

        <div className="h-4 w-[1px] bg-[#2a2e39] mx-1" />

        {/* Timeframe Selector Pills (Disabled in L2 Heatmap mode) */}
        <div
          className={`flex items-center space-x-0.5 ${isHeatmapActive ? 'opacity-40' : ''}`}
          title={
            isHeatmapActive
              ? 'Candle timeframes disabled in L2 Heatmap mode — adjust History & Step in the Heatmap panel'
              : undefined
          }
        >
          {displayedTimeframes.map((tf) => {
            const support = isTimeframeSupported(currentSymbol, tf);
            const isSupported = support.supported && !isHeatmapActive;
            const isActive = !isHeatmapActive && currentTimeframe === tf;
            const disabledReason = isHeatmapActive
              ? 'Disabled in Heatmap mode (continuous L2 tick stream)'
              : support.reason;

            if (!isSupported) {
              return (
                <div
                  key={tf}
                  className="relative group flex items-center px-2 py-1 rounded text-[11px] font-medium text-[#787b86]/40 bg-[#1e222d]/30 border border-[#2a2e39]/40 cursor-not-allowed select-none"
                >
                  <span className="line-through decoration-[#787b86]/40">{tf}</span>

                  {/* Tooltip on hover - positioned below the toolbar so it is always fully visible */}
                  <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 hidden group-hover:flex items-center px-2 py-1 rounded bg-[#1e222d] text-[#d1d4dc] text-[10px] font-normal border border-[#2a2e39] shadow-xl whitespace-nowrap z-50 pointer-events-none">
                    {disabledReason}
                  </div>
                </div>
              );
            }

            return (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#2962ff] text-white shadow-sm font-semibold'
                    : 'hover:bg-[#1e222d] text-[#787b86] hover:text-[#d1d4dc]'
                }`}
              >
                {tf}
              </button>
            );
          })}

          {/* Timeframe Dropdown Button */}
          <button
            ref={tfBtnRef}
            disabled={isHeatmapActive}
            onClick={() => {
              if (!isHeatmapActive) handleToggleDropdown();
            }}
            className={`p-1.5 rounded transition-colors ${
              isHeatmapActive
                ? 'opacity-40 cursor-not-allowed text-[#787b86]'
                : isTfDropdownOpen
                ? 'bg-[#2962ff] text-white cursor-pointer'
                : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d] cursor-pointer'
            }`}
            title={
              isHeatmapActive
                ? 'Candle timeframes disabled in L2 Heatmap mode'
                : 'More Timeframes & Pin Options'
            }
          >
            <ChevronDown size={13} />
          </button>

          {/* Timeframe Dropdown Menu with fixed viewport positioning rendered via portal */}
          {!isHeatmapActive && isTfDropdownOpen && dropdownPos && createPortal(
            <>
              <div
                className="fixed inset-0 z-[9998]"
                onClick={() => setIsTfDropdownOpen(false)}
              />
              <div
                className="fixed w-64 bg-[#1e222d] border border-[#2a2e39] rounded-lg shadow-2xl py-2 z-[9999] text-xs backdrop-blur-md animate-in fade-in zoom-in-95 duration-100"
                style={{ top: dropdownPos.top, left: dropdownPos.left }}
              >
                <div className="px-3 pb-1 text-[10px] font-semibold text-[#787b86] border-b border-[#2a2e39] uppercase tracking-wider flex items-center justify-between">
                  <span>Select Timeframe</span>
                  <span className="text-[9px] lowercase font-normal">★ pin to bar</span>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-[#2a2e39]/50">
                  {ALL_TIMEFRAME_CATEGORIES.map((cat) => (
                    <div key={cat.category} className="py-1">
                      <div className="px-3 py-1 text-[9px] font-bold text-[#787b86] uppercase tracking-wider">
                        {cat.category}
                      </div>
                      {cat.items.map((item) => {
                        const support = isTimeframeSupported(symbol, item.value);
                        const isSupported = support.supported;
                        const isPinned = pinnedTimeframes.includes(item.value);
                        const isActive = timeframe === item.value;

                        const isRange = isRangeTimeframe(item.value);

                        if (!isSupported) {
                          return (
                            <div
                              key={item.value}
                              className="relative group flex items-center justify-between px-3 py-1.5 opacity-40 hover:opacity-75 transition-opacity cursor-not-allowed select-none bg-[#131722]/30"
                            >
                              <div className="flex-1 flex items-center space-x-1.5 text-left text-[#787b86]">
                                <span className="min-w-[2.5rem] font-mono line-through text-[#787b86]/70">{item.value}</span>
                                <span className="text-[11px] text-[#787b86]">{item.label}</span>
                                {isRange && (
                                  <span className="ml-1 text-[9px] font-bold px-1 py-0.2 rounded bg-[#7b2cbf]/30 text-[#c77dff] border border-[#7b2cbf]/50">
                                    L2
                                  </span>
                                )}
                              </div>

                              {/* Tooltip on hover */}
                              <div className="absolute right-12 top-1/2 -translate-y-1/2 hidden group-hover:flex items-center px-2 py-1 rounded bg-[#131722] text-[#d1d4dc] text-[10px] font-normal border border-[#2a2e39] shadow-xl whitespace-nowrap z-50 pointer-events-none">
                                {support.reason}
                              </div>

                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  togglePinTimeframe(item.value);
                                }}
                                className={`p-1 rounded transition-colors ${
                                  isPinned
                                    ? 'text-[#ff9800]'
                                    : 'text-[#787b86]/40 hover:text-[#ff9800] opacity-0 group-hover:opacity-100'
                                }`}
                                title={isPinned ? 'Unpin from topbar' : 'Pin to topbar'}
                              >
                                <Star size={11} fill={isPinned ? '#ff9800' : 'none'} />
                              </button>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={item.value}
                            className={`flex items-center justify-between px-3 py-1.5 hover:bg-[#2a2e39] transition-colors cursor-pointer group ${
                              isActive ? 'bg-[#2a2e39]/60 text-[#2962ff] font-semibold' : 'text-[#d1d4dc]'
                            }`}
                          >
                            <button
                              onClick={() => {
                                setTimeframe(item.value);
                                setIsTfDropdownOpen(false);
                              }}
                              className="flex-1 flex items-center space-x-2 text-left"
                            >
                              <span className="min-w-[2.5rem] font-mono">{item.value}</span>
                              <span className="text-[#787b86] text-[11px] group-hover:text-[#d1d4dc]">
                                {item.label}
                              </span>
                            </button>

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                togglePinTimeframe(item.value);
                              }}
                              className={`p-1 rounded transition-colors ${
                                isPinned
                                  ? 'text-[#ff9800]'
                                  : 'text-[#787b86]/40 hover:text-[#ff9800] opacity-0 group-hover:opacity-100'
                              }`}
                              title={isPinned ? 'Unpin from topbar' : 'Pin to topbar'}
                            >
                              <Star size={11} fill={isPinned ? '#ff9800' : 'none'} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </>,
            document.body
          )}
        </div>

        <div className="h-4 w-[1px] bg-[#2a2e39] mx-1" />

        {/* Bar Types Selector & Dropdown (Locked when L2 Heatmap is active on pane) */}
        <div
          className={`flex items-center space-x-0.5 bg-[#181b27] p-0.5 rounded border border-[#2a2e39] ${
            isHeatmapActive ? 'opacity-45' : ''
          }`}
        >
          {/* Pinned Favorite Bar Types */}
          {pinnedChartTypes.map((type) => {
            const isActive = currentChartType === type;
            const support = isChartTypeSupported(currentSymbol, type);
            const canClick = support.supported && (!isHeatmapActive || type === 'heatmap');
            return (
              <button
                key={type}
                disabled={!canClick}
                onClick={() => {
                  if (canClick) setChartType(type);
                }}
                className={`p-1 rounded transition-colors ${
                  !canClick
                    ? 'opacity-30 cursor-not-allowed select-none text-[#787b86]'
                    : isActive
                    ? 'bg-[#2a2e39] text-white shadow-sm font-semibold cursor-pointer'
                    : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d] cursor-pointer'
                }`}
                title={
                  isHeatmapActive && type !== 'heatmap'
                    ? 'Disabled while L2 Heatmap is active — toggle Heatmap button to exit'
                    : support.supported
                    ? type.replace('_', ' ')
                    : support.reason
                }
              >
                <BarTypeIcon type={type} size={15} strokeWidth={isActive ? 2 : 1.6} />
              </button>
            );
          })}

          {/* Active bar type if not in pinned list */}
          {!pinnedChartTypes.includes(currentChartType) && !isHeatmapActive && (
            <button
              onClick={() => setChartType(currentChartType)}
              className="p-1 rounded bg-[#2a2e39] text-white shadow-sm font-semibold cursor-pointer"
              title={currentChartType.replace('_', ' ')}
            >
              <BarTypeIcon type={currentChartType} size={15} strokeWidth={2} />
            </button>
          )}

          {/* Dropdown Chevron Trigger */}
          <button
            ref={barTypeBtnRef}
            disabled={isHeatmapActive}
            onClick={(e) => {
              if (!isHeatmapActive) handleToggleBarTypeDropdown(e);
            }}
            className={`p-1 rounded transition-colors ${
              isHeatmapActive
                ? 'opacity-35 cursor-not-allowed text-[#787b86]'
                : isBarTypeDropdownOpen
                ? 'bg-[#2962ff] text-white cursor-pointer'
                : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d] cursor-pointer'
            }`}
            title={
              isHeatmapActive
                ? 'Bar types locked in L2 Heatmap mode — toggle Heatmap button to restore'
                : 'More Bar Types & Favorites'
            }
          >
            <ChevronDown size={12} />
          </button>

          {/* Bar Types Dropdown Menu with fixed viewport positioning rendered via portal */}
          {!isHeatmapActive && isBarTypeDropdownOpen && barTypeDropdownPos && createPortal(
            <>
              <div
                className="fixed inset-0 z-[9998]"
                onClick={() => setIsBarTypeDropdownOpen(false)}
              />
              <div
                className="fixed w-52 bg-[#1e222d] border border-[#2a2e39] rounded-lg shadow-2xl py-1.5 z-[9999] text-xs backdrop-blur-md animate-in fade-in zoom-in-95 duration-100 select-none"
                style={{ top: barTypeDropdownPos.top, left: barTypeDropdownPos.left }}
              >
                {BAR_TYPE_CATEGORIES.map((cat, idx) => (
                  <div key={cat.category}>
                    {idx > 0 && <div className="my-1 border-t border-[#2a2e39]" />}
                    <div className="py-0.5">
                      {cat.items.map((item) => {
                        const isActive = currentChartType === item.id;
                        const isPinned = pinnedChartTypes.includes(item.id);
                        const support = isChartTypeSupported(symbol, item.id);

                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              if (!support.supported) return;
                              setChartType(item.id);
                              setIsBarTypeDropdownOpen(false);
                            }}
                            title={support.supported ? undefined : support.reason}
                            className={`group relative flex items-center justify-between px-3 py-1.5 mx-1 rounded-[4px] transition-colors ${
                              !support.supported
                                ? 'opacity-40 cursor-not-allowed select-none text-[#787b86]'
                                : isActive
                                ? 'bg-white text-black font-semibold cursor-pointer'
                                : 'text-[#d1d4dc] hover:bg-[#2a2e39] cursor-pointer'
                            }`}
                          >
                            <div className="flex items-center space-x-2.5">
                              <span className={isActive ? 'text-black' : !support.supported ? 'text-[#787b86]' : 'text-[#787b86] group-hover:text-white'}>
                                <BarTypeIcon type={item.id} size={16} strokeWidth={isActive ? 2 : 1.6} />
                              </span>
                              <span className="text-[12px]">{item.label}</span>
                              {!support.supported && (
                                <span className="ml-1 text-[9px] font-bold px-1 py-0.2 rounded bg-[#7b2cbf]/30 text-[#c77dff] border border-[#7b2cbf]/50">
                                  L2
                                </span>
                              )}
                            </div>

                            <button
                              disabled={!support.supported}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (support.supported) {
                                  togglePinChartType(item.id);
                                }
                              }}
                              className={`p-1 rounded transition-colors ${
                                !support.supported
                                  ? 'opacity-20 cursor-not-allowed'
                                  : isPinned
                                  ? 'text-[#ff9800]'
                                  : 'text-[#787b86]/40 hover:text-[#ff9800] opacity-0 group-hover:opacity-100'
                              }`}
                              title={isPinned ? 'Remove from favorites' : 'Add to favorites'}
                            >
                              <Star size={11} fill={isPinned ? '#ff9800' : 'none'} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>,
            document.body
          )}
        </div>

        <div className="h-4 w-[1px] bg-[#2a2e39] mx-1" />

        {/* Dedicated L2 Heatmap Toggle Button for Active Pane */}
        <button
          disabled={!heatmapSupport.supported}
          onClick={() => {
            if (heatmapSupport.supported) {
              setIsTfDropdownOpen(false);
              setIsBarTypeDropdownOpen(false);
              toggleHeatmapMode(activePaneId);
            }
          }}
          className={`flex items-center space-x-1.5 px-2.5 py-1 rounded border transition-all ${
            !heatmapSupport.supported
              ? 'opacity-40 bg-[#181b27] border-[#2a2e39] text-[#787b86] cursor-not-allowed select-none'
              : isHeatmapActive
              ? 'bg-[#00b4d8]/20 border-[#00b4d8] text-[#38bdf8] font-semibold shadow-[0_0_10px_rgba(0,180,216,0.22)] cursor-pointer'
              : 'bg-[#181b27] border-[#2a2e39] text-[#d1d4dc] hover:bg-[#1e222d] hover:border-[#363a45] cursor-pointer'
          }`}
          title={
            !heatmapSupport.supported
              ? heatmapSupport.reason
              : isHeatmapActive
              ? 'Exit L2 Heatmap mode and restore previous chart type'
              : 'Switch active chart pane to L2 Depth Heatmap'
          }
        >
          <HeatmapIcon
            size={14}
            strokeWidth={isHeatmapActive ? 2.1 : 1.7}
            className={isHeatmapActive ? 'text-[#38bdf8]' : 'text-[#e91e63]'}
          />
          <span>Heatmap</span>
          {!heatmapSupport.supported && (
            <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-[#7b2cbf]/30 text-[#c77dff] border border-[#7b2cbf]/50 leading-none">
              L2
            </span>
          )}
        </button>

        {/* Indicators Button (Disabled when active pane is in Heatmap mode) */}
        <button
          disabled={isHeatmapActive}
          onClick={() => {
            if (!isHeatmapActive) openIndicatorsModal();
          }}
          className={`flex items-center space-x-1.5 px-2.5 py-1 rounded transition-colors ${
            isHeatmapActive
              ? 'opacity-35 text-[#787b86] cursor-not-allowed select-none'
              : 'hover:bg-[#1e222d] text-[#d1d4dc] cursor-pointer'
          }`}
          title={
            isHeatmapActive
              ? 'Candle indicators disabled in L2 Heatmap mode — use the Heatmap sidebar panel'
              : 'Indicators & Strategies'
          }
        >
          <Sparkles size={13} className={isHeatmapActive ? 'text-[#787b86]' : 'text-[#089981]'} />
          <span>Indicators</span>
        </button>

        {/* OrderScript Editor Button */}
        <button
          onClick={toggleBottomDrawer}
          className={`flex items-center space-x-1.5 px-2.5 py-1 rounded transition-colors cursor-pointer ${
            isBottomDrawerOpen
              ? 'bg-[#2962ff]/20 text-[#2962ff] font-medium'
              : 'hover:bg-[#1e222d] text-[#d1d4dc]'
          }`}
          title="Beta Script Editor & Console"
        >
          <Code size={13} className={isBottomDrawerOpen ? 'text-[#2962ff]' : 'text-[#787b86]'} />
          <span className="text-[9px] font-bold px-1 py-0.5 bg-[#2962ff]/20 text-[#2962ff] rounded border border-[#2962ff]/30 leading-none">BETA</span>
          <span>Script Editor</span>
        </button>

        <div className="h-4 w-[1px] bg-[#2a2e39] mx-1" />

        {/* Undo Button */}
        <div className="relative group flex items-center">
          <button
            onClick={canUndo ? undo : undefined}
            aria-label="Undo"
            className={`p-1.5 rounded transition-colors flex items-center justify-center ${
              canUndo
                ? 'text-[#d1d4dc] hover:text-white hover:bg-[#1e222d] cursor-pointer'
                : 'text-[#787b86]/40 cursor-default'
            }`}
          >
            <Undo2 size={14} />
          </button>
          <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-2 hidden group-hover:flex items-center space-x-2 bg-[#1e222d] border border-[#2a2e39] px-2.5 py-1.5 rounded shadow-2xl text-xs whitespace-nowrap z-50">
            <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-[#1e222d] border-t border-l border-[#2a2e39] rotate-45" />
            <span className="text-[#d1d4dc] font-normal">
              {undoDescription ? `Undo ${undoDescription}` : 'Undo'}
            </span>
            <span className="text-[#4f5666]">|</span>
            <span className="flex items-center space-x-1">
              <span className="bg-[#363a45] text-[#d1d4dc] font-mono text-[10px] px-1.5 py-0.5 rounded font-semibold">
                Ctrl
              </span>
              <span className="text-[#787b86] text-[10px] font-bold">+</span>
              <span className="bg-[#363a45] text-[#d1d4dc] font-mono text-[10px] px-1.5 py-0.5 rounded font-semibold">
                Z
              </span>
            </span>
          </div>
        </div>

        {/* Redo Button */}
        <div className="relative group flex items-center">
          <button
            onClick={canRedo ? redo : undefined}
            aria-label="Redo"
            className={`p-1.5 rounded transition-colors flex items-center justify-center ${
              canRedo
                ? 'text-[#d1d4dc] hover:text-white hover:bg-[#1e222d] cursor-pointer'
                : 'text-[#787b86]/40 cursor-default'
            }`}
          >
            <Redo2 size={14} />
          </button>
          <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-2 hidden group-hover:flex items-center space-x-2 bg-[#1e222d] border border-[#2a2e39] px-2.5 py-1.5 rounded shadow-2xl text-xs whitespace-nowrap z-50">
            <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-[#1e222d] border-t border-l border-[#2a2e39] rotate-45" />
            <span className="text-[#d1d4dc] font-normal">
              {redoDescription ? `Redo ${redoDescription}` : 'Redo'}
            </span>
            <span className="text-[#4f5666]">|</span>
            <span className="flex items-center space-x-1">
              <span className="bg-[#363a45] text-[#d1d4dc] font-mono text-[10px] px-1.5 py-0.5 rounded font-semibold">
                Ctrl
              </span>
              <span className="text-[#787b86] text-[10px] font-bold">+</span>
              <span className="bg-[#363a45] text-[#d1d4dc] font-mono text-[10px] px-1.5 py-0.5 rounded font-semibold">
                Y
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Right section: Layout Selector, Workspace Manager, Search, Settings, Snapshot, Fullscreen */}
      <div className="flex items-center space-x-1.5">
        {/* 1. Multi-Chart Grid Layout Selector Button (matches Image 2) */}
        <div className="relative">
          <button
            ref={gridBtnRef}
            onClick={() => setIsLayoutPopoverOpen(!isLayoutPopoverOpen)}
            className={`flex items-center space-x-1.5 px-2 py-1 rounded transition-colors cursor-pointer border ${
              isLayoutPopoverOpen
                ? 'bg-[#2962ff]/20 border-[#2962ff] text-[#2962ff]'
                : 'bg-[#181b27] border-[#2a2e39] text-[#d1d4dc] hover:bg-[#1e222d]'
            }`}
            title="Multi-Chart Grid Layout & Sync Options"
          >
            <LayoutGrid size={13} className="text-[#2962ff]" />
            <span className="font-mono text-[10px] uppercase font-semibold text-[#d1d4dc]">
              {layoutType}
            </span>
            <ChevronDown size={11} className="text-[#787b86]" />
          </button>

          <LayoutSelectorPopover
            isOpen={isLayoutPopoverOpen}
            onClose={() => setIsLayoutPopoverOpen(false)}
            anchorRef={gridBtnRef}
          />
        </div>

        {/* 2. Workspace Selector & Quick Save Menu */}
        <WorkspaceLayoutMenu />

        {/* Vertical divider */}
        <div className="h-4 w-[1px] bg-[#2a2e39] mx-1" />

        {/* 2. Quick Search (Lightning + Search Circle) */}
        <button
          onClick={() => openCommandPalette()}
          className="p-1.5 rounded hover:bg-[#1e222d] text-[#787b86] hover:text-[#d1d4dc] transition-colors cursor-pointer"
          title="Quick Search / Command Palette (Ctrl+K)"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
            <path d="M12 7l-3 5h4l-2 5" />
          </svg>
        </button>

        {/* 3. Settings Icon (Hexagon Nut with Center Hole) */}
        <button
          onClick={() => openChartSettings()}
          className="p-1.5 rounded hover:bg-[#1e222d] text-[#787b86] hover:text-[#d1d4dc] transition-colors cursor-pointer"
          title="Chart Settings"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>

        {/* 4. Snapshot / Camera Icon with 2 Options (Download & Copy) */}
        <div className="relative">
          <button
            ref={snapshotBtnRef}
            onClick={() => setIsSnapshotMenuOpen(!isSnapshotMenuOpen)}
            className={`p-1.5 rounded transition-colors cursor-pointer relative ${
              isSnapshotMenuOpen
                ? 'bg-[#2a2e39] text-white'
                : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#1e222d]'
            }`}
            title="Chart snapshot"
          >
            <Camera size={16} />
          </button>

          {/* Feedback badge */}
          {snapshotFeedback && (
            <div className="absolute -bottom-7 right-0 bg-[#089981] text-white text-[10px] font-medium px-2 py-0.5 rounded shadow-lg z-50 whitespace-nowrap animate-in fade-in duration-100">
              {snapshotFeedback}
            </div>
          )}

          {/* Snapshot Dropdown Popover (matches user image) */}
          {isSnapshotMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setIsSnapshotMenuOpen(false)}
              />
              <div className="absolute right-0 top-full mt-1.5 w-64 bg-[#1e222d] border border-[#2a2e39] rounded-lg shadow-2xl py-2 z-50 animate-in fade-in zoom-in-95 duration-100 select-none">
                <div className="px-3 pb-2 text-[10px] font-semibold text-[#787b86] uppercase tracking-wider">
                  Chart snapshot
                </div>

                <button
                  onClick={handleDownloadSnapshot}
                  className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#2a2e39] transition-colors cursor-pointer text-left group"
                >
                  <div className="flex items-center space-x-2.5 text-xs text-[#d1d4dc] group-hover:text-white">
                    <Download size={15} className="text-[#d1d4dc] group-hover:text-white shrink-0" />
                    <span>Download image</span>
                  </div>
                  <span className="text-[11px] text-[#787b86] font-mono">Ctrl + Alt + S</span>
                </button>

                <button
                  onClick={handleCopySnapshot}
                  className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#2a2e39] transition-colors cursor-pointer text-left group"
                >
                  <div className="flex items-center space-x-2.5 text-xs text-[#d1d4dc] group-hover:text-white">
                    <Copy size={15} className="text-[#d1d4dc] group-hover:text-white shrink-0" />
                    <span>Copy image</span>
                  </div>
                  <span className="text-[11px] text-[#787b86] font-mono">Ctrl + Shift + S</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* 5. Fullscreen Icon (Corner Brackets) */}
        <button
          onClick={handleToggleFullscreen}
          className="p-1.5 rounded hover:bg-[#1e222d] text-[#787b86] hover:text-[#d1d4dc] transition-colors cursor-pointer"
          title={isFullscreen ? 'Exit Fullscreen' : 'Toggle Fullscreen'}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 8V5a2 2 0 0 1 2-2h3" />
            <path d="M16 3h3a2 2 0 0 1 2 2v3" />
            <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
            <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
          </svg>
        </button>
      </div>

      {/* Layout Save Feedback Toast */}
      {layoutFeedback && (
        <div className="fixed top-12 left-1/2 transform -translate-x-1/2 z-50 flex items-center space-x-1.5 bg-[#1e222d]/95 backdrop-blur-md border border-[#089981]/50 text-[#089981] text-xs font-medium px-3.5 py-1.5 rounded-md shadow-2xl animate-in fade-in zoom-in-95 duration-150 select-none">
          <Check size={14} className="text-[#089981]" />
          <span className="text-[#d1d4dc]">{layoutFeedback}</span>
        </div>
      )}
    </div>
  );
};
