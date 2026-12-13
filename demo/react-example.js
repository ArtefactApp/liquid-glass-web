import * as React from 'react';
import { createRoot } from 'react-dom/client';
import {
  GlassProvider, GlassCard, GlassTabBar, GlassToggle, GlassSlider, GlassPlayerCard,
} from '../src/react/index.js';

const e = React.createElement;
function Example() {
  const [tab, setTab] = React.useState(0), [enabled, setEnabled] = React.useState(true), [volume, setVolume] = React.useState(0.62);
  return e(GlassProvider, { preset: 'crystal', theme: 'light', motion: 'bouncy', speed: 1.3, wall: 'aurora' },
    e('main', { className: 'react-demo' },
      e('h1', { className: 'headline' }, 'Glass in React'),
      e(GlassTabBar, { className: 'demo-tabs', tabs: [{ label: 'Listen', icon: 'play' }, { label: 'Library', icon: 'layers' }, { label: 'Search', icon: 'search' }], selected: tab, onSelect: setTab, labels: true }),
      e(GlassCard, { className: 'sample-card', radiusDp: 28 },
        e('p', { className: 'title' }, 'Playback settings'),
        e('div', { className: 'demo-row' }, e('span', { className: 'body-strong' }, 'Spatial audio'), e(GlassToggle, { label: 'Spatial audio', checked: enabled, onChange: setEnabled })),
        e('label', { className: 'stack' }, e('span', { className: 'label' }, `Volume ${Math.round(volume * 100)}%`), e(GlassSlider, { label: 'Volume', value: volume, onChange: setVolume }))),
      e(GlassPlayerCard, { title: 'Glass Morning', artist: 'Artefact', art: '../demo/assets/aurora.jpg', total: 173 }),
      e('p', { className: 'caption' }, `Selected tab: ${['Listen', 'Library', 'Search'][tab]}`)));
}
createRoot(document.getElementById('root')).render(e(Example));
