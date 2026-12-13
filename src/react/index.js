import * as React from 'react';
import { createPortal } from 'react-dom';
import * as Glass from '../index.js';

const StageContext = React.createContext(null);
export function useGlassStage() { return React.useContext(StageContext); }

export function GlassProvider({ children, options = {}, wall, preset, theme, motion: motionName, speed, className, style }) {
  const canvasRef = React.useRef(null), baseRef = React.useRef(null), overlayRef = React.useRef(null);
  const [stage, setStage] = React.useState(null);
  React.useEffect(() => {
    let live = true, instance;
    const opts = { ...options, ...(wall ? { bg: wall } : {}), ...(preset ? { preset } : {}), ...(theme ? { theme } : {}), ...(motionName ? { motion: motionName } : {}), ...(speed != null ? { speed } : {}) };
    instance = new Glass.GlassStage(canvasRef.current, opts);
    instance.init().then(() => {
      if (!live) return;
      instance.baseEl = baseRef.current;
      instance.overlayRoot = overlayRef.current;
      instance.ink.watch(instance.baseEl);
      instance.ink.watch(instance.overlayRoot);
      setStage(instance);
    }).catch((error) => { if (live) queueMicrotask(() => { throw error; }); });
    return () => { live = false; setStage(null); instance?.destroy?.(); };
  }, []);
  React.useEffect(() => { if (stage && preset) stage.setPreset(preset); }, [stage, preset]);
  React.useEffect(() => { if (stage && theme) stage.setTheme(theme); }, [stage, theme]);
  React.useEffect(() => { if (stage && motionName) stage.setMotion(motionName); }, [stage, motionName]);
  React.useEffect(() => { if (stage && speed != null) stage.setSpeed(speed); }, [stage, speed]);
  React.useEffect(() => { if (stage && wall) stage.setBackground(wall); }, [stage, wall]);
  return React.createElement(StageContext.Provider, { value: stage },
    React.createElement('canvas', { ref: canvasRef, className: `glass-provider-canvas ${className ?? ''}`, style: { position: 'fixed', inset: 0, width: '100vw', height: '100vh', ...style }, 'aria-hidden': 'true' }),
    React.createElement('main', { ref: baseRef, className: 'glass-provider-content' }, children),
    React.createElement('div', { ref: overlayRef, className: 'glass-provider-overlays' }));
}

function destroyResult(result) {
  if (!result) return;
  if (typeof result.destroy === 'function') result.destroy();
  else if (typeof result.close === 'function') result.close();
  else if (result.surface && typeof result.surface.destroy === 'function') result.surface.destroy();
  else if (result.el?.remove) result.el.remove();
  else if (result.nodeType) result.remove();
}

function glassComponent(factory, { surface = false, controlled = [] } = {}) {
  return function GlassBoundComponent(props) {
    const stage = useGlassStage(), hostRef = React.useRef(null), callbacks = React.useRef({});
    callbacks.current = Object.fromEntries(Object.entries(props).filter(([k, v]) => /^on[A-Z]/.test(k) && typeof v === 'function').map(([k, v]) => [k, v]));
    callbacks.current.search = props.search;
    const [mount, setMount] = React.useState(null);
    const instanceRef = React.useRef(null);
    const signature = Object.entries(props).filter(([k]) => k !== 'children' && !controlled.includes(k) && !/^on[A-Z]/.test(k)).map(([k, v]) => [k, v]);
    const key = JSON.stringify(signature, (_, v) => typeof v === 'function' ? String(v) : v);
    React.useEffect(() => {
      if (!stage || !hostRef.current) return undefined;
      const layers = new Set(stage.layers), tickers = new Set(stage.tickers), listeners = new Set(stage.listeners);
      const opts = { ...props };
      for (const name of Object.keys(callbacks.current)) opts[name] = (...args) => callbacks.current[name]?.(...args);
      if (props.search && typeof props.search === 'object') {
        opts.search = { ...props.search };
        for (const name of ['onInput','onOpen','onClose','onSubmit']) opts.search[name] = (...args) => callbacks.current.search?.[name]?.(...args);
      }
      const result = factory(stage, opts);
      instanceRef.current = result;
      if (result?.el) hostRef.current.replaceChildren(result.el);
      else if (result?.nodeType) hostRef.current.replaceChildren(result);
      setMount(surface && result?.body ? { result, target: result.body } : { result, target: null });
      return () => {
        instanceRef.current = null; setMount(null); destroyResult(result);
        for (const layer of [...stage.layers]) if (!layers.has(layer)) stage.layers.splice(stage.layers.indexOf(layer), 1);
        for (const ticker of [...stage.tickers]) if (!tickers.has(ticker)) stage.tickers.delete(ticker);
        for (const listener of [...stage.listeners]) if (!listeners.has(listener)) stage.listeners.delete(listener);
        stage.wake();
      };
    // Signature captures every factory option; callback refs keep handlers current without rebuilding.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stage, key]);
    React.useEffect(() => {
      const result = instanceRef.current;
      if (!result) return;
      for (const prop of controlled) {
        if (!(prop in props)) continue;
        if (prop === 'selected' && typeof result.select === 'function') result.select(props[prop]);
        else if ((prop === 'value' || prop === 'checked' || prop === 'selected') && typeof result.set === 'function') result.set(props[prop]);
        else if (prop === 'value' && result.input) result.input.value = props.value;
      }
    }, [stage, key, ...controlled.map((prop) => props[prop])]);
    return React.createElement(React.Fragment, null,
      React.createElement('span', { ref: hostRef, style: { display: 'contents' } }),
      mount?.target && props.children ? createPortal(props.children, mount.target) : null);
  };
}

export const GlassCircle = glassComponent(Glass.GlassCircle);
export const GlassControl = glassComponent((stage, props) => new Glass.GlassControl(stage, props));
export const GlassPill = glassComponent(Glass.GlassPill);
export const GlassChip = glassComponent(Glass.GlassChip);
export const GlassBackButton = glassComponent(Glass.GlassBackButton);
export const GlassTextAction = glassComponent(Glass.GlassTextAction);
export const GlassCard = glassComponent(Glass.GlassCard, { surface: true });
export const GlassPanel = glassComponent(Glass.GlassPanel, { surface: true });
export const GlassBar = glassComponent(Glass.GlassBar, { surface: true });
export const GlassRow = glassComponent(Glass.GlassRow);
export const BarGlyphButton = glassComponent(Glass.BarGlyphButton);
export const GlassToggle = glassComponent(Glass.GlassToggle, { controlled: ['checked'] });
export const GlassSlider = glassComponent(Glass.GlassSlider, { controlled: ['value'] });
export const GlassRadio = glassComponent(Glass.GlassRadio, { controlled: ['selected'] });
export const GlassTick = glassComponent(Glass.GlassTick, { controlled: ['selected'] });
export const GlassLoader = glassComponent(Glass.GlassLoader);
export const GlassTextField = glassComponent(Glass.GlassTextField, { controlled: ['value'] });
export const GlassStepper = glassComponent(Glass.GlassStepper, { controlled: ['value'] });
export const GlassProgress = glassComponent(Glass.GlassProgress, { controlled: ['value'] });
export const GlassSearch = glassComponent(Glass.GlassSearch);
export const GlassTabs = glassComponent(Glass.GlassTabs, { controlled: ['selected'] });
export const GlassTabBar = glassComponent(Glass.GlassTabBar, { controlled: ['selected'] });
export const GlassSegmented = glassComponent(Glass.GlassSegmented, { controlled: ['selected'] });
export const GlassPlayerCard = glassComponent(Glass.GlassPlayerCard);
export const GlassPhotoNoteCard = glassComponent(Glass.GlassPhotoNoteCard);
export const GlassPhotoCard = glassComponent(Glass.GlassPhotoCard);
export const GlassFilesCard = glassComponent(Glass.GlassFilesCard);
export const GlassThoughtCard = glassComponent(Glass.GlassThoughtCard);
export const GlassVoiceCard = glassComponent(Glass.GlassVoiceCard);
export const ListCard = glassComponent(Glass.ListCard);
export const CheckPill = glassComponent(Glass.CheckPill);
export const NoteCard = glassComponent(Glass.NoteCard);
export const ThoughtCard = glassComponent(Glass.ThoughtCard);
export const VoiceCard = glassComponent(Glass.VoiceCard);
export const RecentCard = glassComponent(Glass.RecentCard);
export const StarredCard = glassComponent(Glass.StarredCard);
export const CollectionCard = glassComponent(Glass.CollectionCard);
export const GlassSegmentedControl = GlassSegmented;
export function Bento({ children }) { return React.createElement('div', { className: 'bento' }, children); }
export function Stack({ children }) { return React.createElement('div', { className: 'bento-stack' }, children); }

function useOverlayFactory(factory, options) {
  const stage = useGlassStage(), current = React.useRef(null);
  const close = React.useCallback(() => { destroyResult(current.current); current.current = null; }, []);
  const open = React.useCallback((next = options) => { close(); if (stage) current.current = factory(stage, next ?? {}); return current.current; }, [stage, factory, options, close]);
  React.useEffect(() => close, [close]);
  return [open, close];
}
export const useGlassDialog = (options) => useOverlayFactory(Glass.GlassDialog, options);
export const useGlassSheet = (options) => useOverlayFactory(Glass.GlassSheet, options);
export const useGlassToast = (options) => useOverlayFactory(Glass.GlassToast, options);
export function useGlassOverlay() {
  const stage = useGlassStage(), current = React.useRef(null);
  const close = React.useCallback(() => { destroyResult(current.current); current.current = null; }, []);
  const open = React.useCallback((kind, options = {}) => {
    const factory = ({ dialog: Glass.GlassDialog, sheet: Glass.GlassSheet, toast: Glass.GlassToast })[kind];
    if (!factory || !stage) return null;
    close(); current.current = factory(stage, options); return current.current;
  }, [stage, close]);
  React.useEffect(() => close, [close]);
  return { open, close };
}
