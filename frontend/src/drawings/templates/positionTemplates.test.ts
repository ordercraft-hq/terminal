declare const process: { exit: (code: number) => never };

const storageMap = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (k: string) => storageMap.get(k) ?? null,
    setItem: (k: string, v: string) => storageMap.set(k, v),
    removeItem: (k: string) => storageMap.delete(k),
    clear: () => storageMap.clear(),
  },
  configurable: true,
});

import { drawingTemplateManager } from './DrawingTemplateManager.ts';
import { inferBarIntervalSec } from '../helpers/drawingCoordinates.ts';
import { LongPositionTool, ShortPositionTool } from '../tools/PositionTool.ts';
import type { UserDrawing } from '../types.ts';

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string) {
  if (cond) {
    passed++;
    console.log(`  PASS: ${msg}`);
  } else {
    failed++;
    console.error(`  FAIL: ${msg}`);
  }
}

console.log('\n--- 1. Position Templates Isolation & Level Preservation ---');
{
  const longDrawing: UserDrawing = {
    id: 'long_1',
    type: 'long_position',
    anchors: [
      { time: 1700000000, price: 20000 },
      { time: 1700000600, price: 20100 },
      { time: 1700000600, price: 19950 },
    ],
    color: '#00ffaa',
    lineWidth: 2,
    lineStyle: 'dashed',
    options: {
      accountSize: 50000,
      lotSize: 3,
      risk: 500,
      riskType: 'USD',
      targetColor: 'rgba(0, 255, 170, 0.35)',
      stopColor: 'rgba(255, 80, 80, 0.35)',
      entryPrice: 20000,
      profitLevelPrice: 20100,
      stopLevelPrice: 19950,
    },
  };

  const savedLong = await drawingTemplateManager.saveTemplate('long_position', 'Pro Long', longDrawing);
  assert(savedLong.toolType === 'long_position', 'Long template saved with long_position type');
  assert(savedLong.settings.options?.lotSize === 3, 'Position template retains lotSize sizing');
  assert(savedLong.settings.options?.profitLevelPrice === undefined, 'Template strips instance profitLevelPrice');
  assert(savedLong.settings.options?.stopLevelPrice === undefined, 'Template strips instance stopLevelPrice');
  assert(savedLong.settings.options?.entryPrice === undefined, 'Template strips instance entryPrice');
  assert(savedLong.settings.options?.profitLevelTicks === 10000, 'Template derives relative profitLevelTicks when omitted');
  assert(savedLong.settings.options?.stopLevelTicks === 5000, 'Template derives relative stopLevelTicks when omitted');

  // Explicit 50-tick TP / 25-tick SL preset ("Def 50-25" scenario on NQ tickSize=0.25)
  const preset5025Drawing: UserDrawing = {
    id: 'long_nq_5025',
    type: 'long_position',
    anchors: [
      { time: 1700000000, price: 26750 },
      { time: 1700000600, price: 26762.5 }, // +50 ticks * 0.25
      { time: 1700000600, price: 26743.75 }, // -25 ticks * 0.25
    ],
    color: '#00ccff',
    lineWidth: 2,
    lineStyle: 'solid',
    options: {
      tickSize: 0.25,
      profitLevelTicks: 50,
      stopLevelTicks: 25,
      entryPrice: 26750,
      profitLevelPrice: 26762.5,
      stopLevelPrice: 26743.75,
    },
  };
  const tmpl5025 = await drawingTemplateManager.saveTemplate('long_position', 'Def 50-25', preset5025Drawing);
  const targetNqLong: UserDrawing = {
    id: 'long_nq_new',
    type: 'long_position',
    anchors: [
      { time: 1700002000, price: 27000 },
      { time: 1700002600, price: 27005 },
      { time: 1700002600, price: 26997 },
    ],
    color: '#089981',
    lineWidth: 1.5,
    lineStyle: 'solid',
    options: {
      tickSize: 0.25,
      entryPrice: 27000,
      profitLevelPrice: 27005,
      stopLevelPrice: 26997,
    },
  };
  const applied5025 = drawingTemplateManager.applyTemplate(targetNqLong, tmpl5025);
  assert(applied5025.color === '#00ccff', 'Def 50-25 applies color to new position');
  assert(applied5025.anchors[0].price === 27000, 'Def 50-25 preserves new position entry price');
  assert(applied5025.anchors[1].price === 27012.5, 'Def 50-25 applies +50 ticks TP (27012.5)');
  assert(applied5025.anchors[2].price === 26993.75, 'Def 50-25 applies -25 ticks SL (26993.75)');

  const longTemplates = drawingTemplateManager.getTemplatesForTool('long_position');
  const shortTemplates = drawingTemplateManager.getTemplatesForTool('short_position');
  assert(longTemplates.some((t) => t.name === 'Pro Long'), 'Long template appears for long_position');
  assert(!shortTemplates.some((t) => t.name === 'Pro Long'), 'Long template does NOT pollute short_position');

  const otherLong: UserDrawing = {
    id: 'long_2',
    type: 'long_position',
    anchors: [
      { time: 1700001000, price: 25000 },
      { time: 1700001600, price: 25200 },
      { time: 1700001600, price: 24900 },
    ],
    color: '#089981',
    lineWidth: 1.5,
    lineStyle: 'solid',
    options: {
      entryPrice: 25000,
      profitLevelPrice: 25200,
      stopLevelPrice: 24900,
      lotSize: 1,
    },
  };

  const applied = drawingTemplateManager.applyTemplate(otherLong, savedLong);
  assert(applied.color === '#00ffaa', 'Applied template updates color');
  assert(applied.lineStyle === 'dashed', 'Applied template updates lineStyle');
  assert(applied.options?.lotSize === 3, 'Applied template updates lotSize');
  assert(applied.options?.entryPrice === 25000, 'Applied template preserves destination entryPrice');
  assert(applied.options?.profitLevelPrice === 25100 && applied.anchors[1].price === 25100, 'Applied template scales destination profitLevelPrice relative to entry');
  assert(applied.options?.stopLevelPrice === 24950 && applied.anchors[2].price === 24950, 'Applied template scales destination stopLevelPrice relative to entry');

  const shortDrawing: UserDrawing = {
    id: 'short_1',
    type: 'short_position',
    anchors: [
      { time: 1700000000, price: 20000 },
      { time: 1700000600, price: 19900 },
      { time: 1700000600, price: 20050 },
    ],
    color: '#ff0055',
    lineWidth: 2,
    lineStyle: 'solid',
    options: {
      risk: 300,
      entryPrice: 20000,
      profitLevelPrice: 19900,
      stopLevelPrice: 20050,
    },
  };
  await drawingTemplateManager.saveTemplate('short_position', 'Pro Short', shortDrawing);
  assert(
    drawingTemplateManager.getTemplatesForTool('short_position').some((t) => t.name === 'Pro Short') &&
      !drawingTemplateManager.getTemplatesForTool('long_position').some((t) => t.name === 'Pro Short'),
    'Short template appears only for short_position and NOT long_position'
  );

  const resetShort = drawingTemplateManager.resetToDefaults(shortDrawing);
  assert(resetShort.color === '#f23645', 'resetToDefaults uses Short red default color');
  assert(resetShort.options?.profitLevelPrice === 19900, 'resetToDefaults preserves short profitLevelPrice');
}

console.log('\n--- 2. inferBarIntervalSec & Position hitTest Priority ---');
{
  // Normal 60s bars followed by a huge weekend gap before last bar
  const candles = [
    { time: 1000, open: 1, high: 2, low: 1, close: 2, volume: 1 },
    { time: 1060, open: 1, high: 2, low: 1, close: 2, volume: 1 },
    { time: 1120, open: 1, high: 2, low: 1, close: 2, volume: 1 },
    { time: 1180, open: 1, high: 2, low: 1, close: 2, volume: 1 },
    { time: 200000, open: 1, high: 2, low: 1, close: 2, volume: 1 },
  ];
  assert(inferBarIntervalSec(candles) === 60, 'inferBarIntervalSec ignores trailing weekend gap');

  const longTool = new LongPositionTool();
  const shortTool = new ShortPositionTool();
  assert(longTool.isLong && !shortTool.isLong, 'Long and Short tools expose distinct polarity');
}

console.log('\n--- 3. Sticky Last-Used Drawing Settings Across Draws & Sessions ---');
{
  const customizedRect: UserDrawing = {
    id: 'rect_1',
    type: 'rectangle',
    anchors: [
      { time: 1700000000, price: 100 },
      { time: 1700000600, price: 110 },
    ],
    color: '#ff9800',
    lineWidth: 3,
    lineStyle: 'dashed',
    text: 'Order Block',
    options: {
      borderColor: '#ff9800',
      borderWidth: 3,
      borderStyle: 'dashed',
      backgroundColor: 'rgba(255, 152, 0, 0.3)',
      showBackground: true,
      text: 'Order Block',
      textColor: '#ffeb3b',
    },
  };

  drawingTemplateManager.saveLastUsedSettings(customizedRect);

  const freshRect: UserDrawing = {
    id: 'rect_2',
    type: 'rectangle',
    anchors: [
      { time: 1700002000, price: 200 },
      { time: 1700002600, price: 220 },
    ],
    color: '#2962ff',
    lineWidth: 1,
    lineStyle: 'solid',
    options: {
      borderColor: '#2962ff',
      backgroundColor: 'rgba(41, 98, 255, 0.2)',
    },
  };

  const inherited = drawingTemplateManager.applyLastUsedSettings(freshRect);
  assert(inherited.color === '#ff9800', 'New rectangle inherits customized color');
  assert(inherited.lineWidth === 3, 'New rectangle inherits customized lineWidth');
  assert(inherited.lineStyle === 'dashed', 'New rectangle inherits customized lineStyle');
  assert(inherited.options?.backgroundColor === 'rgba(255, 152, 0, 0.3)', 'New rectangle inherits customized backgroundColor');
  assert(inherited.options?.textColor === '#ffeb3b', 'New rectangle inherits text styling');
  assert(!inherited.text && !inherited.options?.text, 'New rectangle does not copy literal instance text');

  const rawBackup = storageMap.get('ordercraft_drawing_last_used_v1') || '';
  assert(rawBackup.includes('#ff9800'), 'Last-used drawing settings persisted to localStorage');

  const exported = drawingTemplateManager.exportLastUsedRecord();
  drawingTemplateManager.clearLastUsedSettings('rectangle');
  assert(!drawingTemplateManager.getLastUsedSettings('rectangle'), 'clearLastUsedSettings removes sticky style');

  drawingTemplateManager.importLastUsedRecord(exported);
  assert(drawingTemplateManager.getLastUsedSettings('rectangle')?.color === '#ff9800', 'importLastUsedRecord restores across layouts');
}

console.log(`\nPASSED: ${passed}, FAILED: ${failed}`);
if (failed > 0) process.exit(1);
