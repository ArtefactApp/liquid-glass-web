// The registry is the source for Docs, Studio and executable examples. Defaults and option ranges mirror factory signatures.
const schema = (name, type, value, range = '') => ({ name, type, default: value, range });
const oneLiners = { install: 'Install the library from the public repository.', provider: 'Create a stage and connect it to a React application.', theme: 'Set the glass profile, theme and motion style.', speed: 'Adjust the stage animation speed.', setClip: 'Clip glass layers to a viewport rectangle.', ink: 'Draw page text and icons into the glass scene.', profiles: 'Tune the glass profiles and optical constants.' };
const e = (id, category, name, factory, defaults = {}, options = []) => ({ id, category, name, factory, defaults, options, summary: oneLiners[id] || `${name} for expressive web interfaces.`, install: 'npm install github:ArtefactApp/liquid-glass-web', import: id === 'install' ? 'npm install github:ArtefactApp/liquid-glass-web' : factory ? `import { ${factory} } from 'liquid-glass-web';` : id.startsWith('use') ? `import { ${id} } from 'liquid-glass-web/react';` : id === 'provider' ? "import { GlassProvider } from 'liquid-glass-web/react';" : "import { GlassStage } from 'liquid-glass-web';" });

export const registry = [
  e('install', 'Getting started', 'Install', null, {}, [schema('command','string','npm install github:ArtefactApp/liquid-glass-web')]),
  e('provider', 'Getting started', 'Provider and stage', null, {}, [schema('options','object',{}),schema('wall','string','auto'),schema('preset','enum','crystal',['default','frosted','crystal','lite']),schema('theme','enum','light',['light','dark']),schema('motion','enum','bouncy',['calm','normal','bouncy','jelly']),schema('speed','number',1.3,'0.1–4')]),
  e('theme', 'Getting started', 'Profiles, theme and motion', null, {}, [schema('preset','enum','crystal',['default','frosted','crystal','lite']),schema('theme','enum','light',['light','dark']),schema('motion','enum','bouncy',['calm','normal','bouncy','jelly'])]),
  e('speed', 'Getting started', 'Animation speed', null, {}, [schema('speed','number',1.3,'0.1–4')]),
  e('GlassCircle', 'Buttons', 'GlassCircle', 'GlassCircle', { icon: 'plus', label: 'Add' }, [schema('icon','string','plus'),schema('label','string','Add'),schema('sizeDp','number',40,'24–72 dp'),schema('tint','string',null),schema('surface','string',null),schema('blurDp','number',2,'0+ dp'),schema('candyBase','boolean',true),schema('onClick','function',null),schema('z','number',10),schema('group','object',null)]),
  e('GlassPill', 'Buttons', 'GlassPill', 'GlassPill', { text: 'Continue', label: 'Continue' }, [schema('text','string','Continue'),schema('label','string','Continue'),schema('tint','string',null),schema('heightDp','number',48,'32–64 dp'),schema('paddingDp','number',16,'0+ dp'),schema('blurDp','number',2,'0+ dp'),schema('onClick','function',null),schema('z','number',10),schema('group','object',null)]),
  e('GlassChip', 'Buttons', 'GlassChip', 'GlassChip', { text: 'Recent', label: 'Recent' }, [schema('text','string','Recent'),schema('label','string','Recent'),schema('heightDp','number',40,'28–56 dp'),schema('paddingDp','number',16,'0+ dp'),schema('fill','function',null,'returns RGBA'),schema('onClick','function',null),schema('z','number',10),schema('group','object',null)]),
  e('GlassBackButton', 'Buttons', 'GlassBackButton', 'GlassBackButton', { label: 'Back' }, [schema('label','string','Back'),schema('icon','string','chevron-left'),schema('sizeDp','number',40,'24–72 dp'),schema('onClick','function',null),schema('z','number',10),schema('group','object',null)]),
  e('GlassTextAction', 'Buttons', 'GlassTextAction', 'GlassTextAction', { text: 'Continue', primary: true }, [schema('text','string','Continue'),schema('primary','boolean',false),schema('accent','enum','Sky',['Sky','Mint','Tomato','Grape','Lemon','Tangerine']),schema('enabled','boolean',true),schema('onClick','function',null),schema('z','number',10),schema('group','object',null)]),
  e('GlassCard', 'Surfaces', 'GlassCard', 'GlassCard', { className: 'sample-card', children: [] }, [schema('children','node[]',[]),schema('className','string',''),schema('radiusDp','number',28,'12–48 dp'),schema('z','number',5,'0–200'),schema('group','object',null),schema('tag','string','div'),schema('role','string',null),schema('overrides','object',null),schema('appear','function',null,'returns { scale, alpha, ty }')]),
  e('GlassPanel', 'Surfaces', 'GlassPanel', 'GlassPanel', { children: [] }, [schema('children','node[]',[]),schema('className','string',''),schema('radiusDp','number',28,'12–48 dp'),schema('z','number',5,'0–200'),schema('group','object',null),schema('tag','string','div'),schema('role','string',null),schema('overrides','object',null),schema('appear','function',null,'returns { scale, alpha, ty }')]),
  e('GlassBar', 'Surfaces', 'GlassBar', 'GlassBar', { children: [] }, [schema('children','node[]',[]),schema('className','string',''),schema('radiusDp','number',999,'20–999 dp'),schema('z','number',5,'0–200'),schema('group','object',null),schema('tag','string','div'),schema('role','string',null),schema('overrides','object',null),schema('appear','function',null,'returns { scale, alpha, ty }')]),
  e('GlassRow', 'Surfaces', 'GlassRow', 'GlassRow', { label: 'Appearance', icon: 'palette', value: 'Crystal' }, [schema('label','string','Appearance'),schema('icon','string','palette'),schema('accent','string','Sky'),schema('value','string',''),schema('destructive','boolean',false),schema('trailing','node',null),schema('onClick','function',null)]),
  e('GlassToggle', 'Controls', 'GlassToggle', 'GlassToggle', { checked: true, label: 'Wi-Fi' }, [schema('checked','boolean',false),schema('label','string','Switch'),schema('accent','enum','Mint',['Sky','Mint','Tomato','Grape','Lemon','Tangerine']),schema('group','object',null)]),
  e('GlassSlider', 'Controls', 'GlassSlider', 'GlassSlider', { value: 0.62, range: [0,1], label: 'Volume' }, [schema('value','number',0,'0–1'),schema('range','array',[0,1],'[min, max]'),schema('label','string','Slider'),schema('accent','enum','Sky',['Sky','Mint','Tomato','Grape','Lemon','Tangerine'])]),
  e('GlassRadio', 'Controls', 'GlassRadio', 'GlassRadio', { selected: true, label: 'Option' }, [schema('selected','boolean',false),schema('label','string','Option'),schema('accent','string','Sky')]),
  e('GlassTick', 'Controls', 'GlassTick', 'GlassTick', { selected: true, label: 'Done' }, [schema('selected','boolean',false),schema('label','string','Tick'),schema('disc','string','#fff'),schema('check','string','#172033')]),
  e('GlassLoader', 'Controls', 'GlassLoader', 'GlassLoader', { label: 'Loading' }, [schema('sizeDp','number',64,'32–96 dp'),schema('color','string','Sky'),schema('tint','number',0.1,'0–1')]),
  e('GlassTextField', 'Controls', 'GlassTextField', 'GlassTextField', { placeholder: 'Name this note', label: 'Note name' }, [schema('value','string',''),schema('placeholder','string',''),schema('password','boolean',false),schema('error','boolean',false),schema('label','string','')]),
  e('GlassStepper', 'Controls', 'GlassStepper', 'GlassStepper', { value: 3, min: 0, max: 10, label: 'Copies' }, [schema('value','number',1,'min–max'),schema('min','number',0),schema('max','number',10),schema('step','number',1,'> 0'),schema('label','string','Amount')]),
  e('GlassProgress', 'Controls', 'GlassProgress', 'GlassProgress', { value: 0.64, label: 'Progress' }, [schema('value','number',0,'0–1'),schema('label','string','Progress'),schema('accent','enum','Sky',['Sky','Mint','Tomato','Grape','Lemon','Tangerine'])]),
  e('GlassTabs', 'Navigation', 'GlassTabs', 'GlassTabs', { tabs: [{label:'Home',icon:'image'},{label:'Files',icon:'layers'}], selected: 0, label: 'Sections' }, [schema('tabs','array',[{label:'Home',icon:'image'},{label:'Files',icon:'layers'}]),schema('selected','number',0,'0..tabs.length-1'),schema('heightDp','number',64,'40–100 dp'),schema('label','string','Tabs')]),
  e('GlassTabBar', 'Navigation', 'GlassTabBar', 'GlassTabBar', { tabs: [{label:'Home',icon:'image'},{label:'Files',icon:'layers'}], selected: 0, search: true, label: 'Sections' }, [schema('tabs','array',[{label:'Home',icon:'image'},{label:'Files',icon:'layers'}]),schema('selected','number',0,'0..tabs.length-1'),schema('labels','boolean',false),schema('search','object',null,'{ placeholder, onInput, onSubmit }'),schema('heightDp','number',62,'40–100 dp')]),
  e('GlassSegmented', 'Navigation', 'GlassSegmented', 'GlassSegmented', { options: ['Day','Week','Month'], selected: 1, label: 'Range' }, [schema('options','array',['Day','Week','Month']),schema('selected','number',0,'0..options.length-1'),schema('heightDp','number',38,'28–60 dp'),schema('label','string','Choose')]),
  e('GlassSearch', 'Navigation', 'GlassSearch', 'GlassSearch', { placeholder: 'Search files', label: 'Search' }, [schema('placeholder','string','Search'),schema('widthDp','number',260,'120–560 dp'),schema('heightDp','number',44,'32–64 dp'),schema('label','string','Search')]),
  e('GlassDialog', 'Overlays', 'GlassDialog', 'GlassDialog', { title: 'Save changes?', content: 'Your edits stay on this device.', confirm: 'Save', dismiss: 'Cancel' }, [schema('title','string',''),schema('content','string',''),schema('confirm','string',''),schema('dismiss','string',''),schema('destructive','boolean',false),schema('blurDp','number',16,'0–40 dp')]),
  e('GlassSheet', 'Overlays', 'GlassSheet', 'GlassSheet', { title: 'Share', subtitle: 'Choose a destination', content: [] }, [schema('title','string',''),schema('subtitle','string',''),schema('maxHeightFraction','number',0.86,'0.4–0.95'),schema('blurDp','number',16,'0–40 dp')]),
  e('GlassToast', 'Overlays', 'GlassToast', 'GlassToast', { text: 'Saved to Files', action: 'Undo' }, [schema('text','string','Saved'),schema('action','string',''),schema('duration','number',4000,'0–60000 ms'),schema('blurDp','number',16,'0–40 dp')]),
  e('GlassMorphMenu', 'Overlays', 'GlassMorphMenu', 'GlassMorphMenu', { items: [{label:'Share',icon:'share-2'}] }, [schema('button','object',null,'GlassControl'),schema('items','array',[],'[{ label, icon, onClick }]'),schema('menuWidthDp','number',236,'160–360 dp')]),
  e('GlassPlayerCard', 'Cards', 'GlassPlayerCard', 'GlassPlayerCard', { title: 'Glass Morning', artist: 'Artefact', total: 173 }, [schema('title','string','Untitled'),schema('artist','string',''),schema('src','string',null),schema('total','number',173,'seconds'),schema('radiusDp','number',34,'16–48 dp')]),
  e('GlassPhotoNoteCard', 'Cards', 'GlassPhotoNoteCard', 'GlassPhotoNoteCard', { src: '../demo/assets/aurora.jpg', title: 'Image Notes', caption: '2h ago' }, [schema('src','string',''),schema('title','string','Image Notes'),schema('caption','string',''),schema('fade','array',[0.4,0.86],'[0–1, 0–1]'),schema('heightDp','number',190,'80–320 dp')]),
  e('GlassPhotoCard', 'Cards', 'GlassPhotoCard', 'GlassPhotoCard', { src: '../demo/assets/aurora.jpg', title: 'Highlights', subtitle: '25 May 2026', chips: [] }, [schema('src','string',''),schema('title','string','Highlights'),schema('subtitle','string',''),schema('position','string','50% 35%'),schema('heightDp','number',190,'80–320 dp')]),
  e('GlassFilesCard', 'Cards', 'GlassFilesCard', 'GlassFilesCard', { title: 'Your files', heightDp: 124 }, [schema('title','string','Your files'),schema('heightDp','number',124,'80–240 dp'),schema('radiusDp','number',30,'16–48 dp')]),
  e('GlassThoughtCard', 'Cards', 'GlassThoughtCard', 'GlassThoughtCard', { lines: ['Thought','of the','day'], date: 'Today' }, [schema('lines','array',['Thought','of the','day']),schema('date','string',''),schema('color','string','#406d9a'),schema('heightDp','number',0,'0 uses intrinsic')]),
  e('GlassVoiceCard', 'Cards', 'GlassVoiceCard', 'GlassVoiceCard', { label: 'Voice note', count: 9 }, [schema('src','string',null),schema('record','boolean',true),schema('label','string','Voice note'),schema('count','number',9,'1–32'),schema('heightDp','number',92,'60–180 dp')]),
  e('ListCard', 'Cards', 'ListCard', 'ListCard', { title: 'Today', glass: true, items: [{text:'Buy food',done:false}] }, [schema('title','string','Untitled list'),schema('items','array',[],'[{ text, done }]'),schema('maxItems','number',4,'0+'),schema('glass','boolean',false),schema('radiusDp','number',30,'16–48 dp')]),
  e('Bento', 'Layout', 'Bento', 'Bento', {}, [schema('cards','array',[],'Factory results or elements')]),
  e('Stack', 'Layout', 'Stack', 'Stack', {}, [schema('cards','array',[],'Factory results or elements')]),
  e('setClip', 'Layout', 'stage.setClip', null),
  e('ink', 'Advanced', 'Ink layer and adaptive ink', null),
  e('profiles', 'Advanced', 'Presets, LENS and PILL', null, {}, [schema('preset','enum','crystal',['default','frosted','crystal','lite']),schema('LENS','object',{blurDp:1,refHDp:10,refADp:14,depth:0.5,prism:1,tint:[1,1,1,0.05],rim:1.3,bevel:0.15}),schema('PILL','object',{light:[0,0,0,0.22],dark:[1,1,1,0.18]})]),
  e('useGlassDialog', 'Overlays', 'useGlassDialog', null, { options: { title: 'Save changes?', content: 'Your edits stay on this device.', confirm: 'Save', dismiss: 'Cancel' } }, [schema('options','object',{})]),
  e('useGlassSheet', 'Overlays', 'useGlassSheet', null, { options: { title: 'Share', subtitle: 'Choose a destination' } }, [schema('options','object',{})]),
  e('useGlassToast', 'Overlays', 'useGlassToast', null, { options: { text: 'Saved to Files', action: 'Undo' } }, [schema('options','object',{})]),
  e('useGlassStage', 'Advanced', 'useGlassStage', null),
];

export const categories = [...new Set(registry.map((item) => item.category))];
const componentPresets = {
  GlassCircle: [{ name: 'Blue accent', values: { tint: '#0A84FF' } }, { name: 'Muted', values: { candyBase: false } }],
  GlassPill: [{ name: 'Save', values: { text: 'Save', label: 'Save', tint: 'Sky' } }, { name: 'Delete', values: { text: 'Delete', label: 'Delete', tint: 'Tomato' } }],
  GlassSlider: [{ name: 'Quiet', values: { value: 0.24 } }, { name: 'Full', values: { value: 0.88 } }],
  GlassProgress: [{ name: 'Quarter', values: { value: 0.25 } }, { name: 'Complete', values: { value: 1 } }],
};
for (const entry of registry) entry.presets = componentPresets[entry.id] || [];
const literal = (value) => JSON.stringify(value, null, 2);
export function optionsLiteral(entry, tuned = {}, onlyChanged = false) {
  const values = { ...entry.defaults, ...tuned };
  if (onlyChanged) return Object.fromEntries(Object.entries(tuned).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(entry.defaults[key])));
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}
export function codeFor(entry, framework = 'React', tuned = {}, onlyChanged = false) {
  const props = optionsLiteral(entry, tuned, onlyChanged);
  if (framework === 'HTML / JS') {
    if (entry.id === 'install') return '// npm install liquid-glass-web';
    if (entry.id === 'provider') return 'stage.baseEl = document.querySelector("#page") ?? stage.baseEl;\nstage.overlayRoot = document.querySelector("#overlays") ?? document.querySelector("#overlay-root") ?? stage.overlayRoot;\nstage.ink.watch(stage.baseEl);';
    if (entry.id === 'theme' || entry.id === 'profiles') return "stage.setPreset('crystal');\nstage.setTheme('light');\nstage.setMotion('bouncy');";
    if (entry.id === 'speed') return 'stage.setSpeed(1.3);';
    if (entry.id === 'setClip') return 'stage.setClip(-1, 20, (rect) => ({ ...rect, h: 480 * stage.u, fade: 36 * stage.u }));';
    if (entry.id === 'ink') return 'stage.ink.watch(document.querySelector("#page") ?? stage.baseEl);';
    if (entry.id === 'useGlassStage') return "const currentStage = window.__docs?.stage;\nif (currentStage) { currentStage.setTheme('dark'); currentStage.setPreset('crystal'); }";
    if (entry.id === 'useGlassDialog' || entry.id === 'useGlassSheet' || entry.id === 'useGlassToast') {
      const factory = entry.id.replace('use', '');
      return `const { ${factory} } = await import('/src/index.js');\nconst overlay = ${factory}(stage, ${literal(entry.defaults.options)});\n// Close it from the host page when the interaction ends.\noverlay.close?.();`;
    }
    if (entry.id === 'Bento') return "const { Bento, GlassCard } = await import('/src/index.js');\nconst sample = Bento(GlassCard(stage, { children: [] }));\ndocument.querySelector('#preview').append(sample);";
    if (entry.id === 'Stack') return "const { Stack, GlassCard } = await import('/src/index.js');\nconst sample = Stack(GlassCard(stage, { children: [] }));\ndocument.querySelector('#preview').append(sample);";
    if (entry.id === 'GlassMorphMenu') return "const { GlassCircle, GlassMorphMenu } = await import('/src/index.js');\nconst button = GlassCircle(stage, { icon: 'ellipsis', label: 'More' });\ndocument.querySelector('#preview').append(button.el);\nconst menu = GlassMorphMenu(stage, { button, items: [{ label: 'Share', icon: 'share-2' }], screenEl: document.querySelector('#preview') });\nbutton.press.o.onClick = () => menu.open();";
    if (!entry.factory) return '// This setup example uses the stage created by the host page.';
    const variable = `sample_${entry.id.replace(/[^A-Za-z0-9_]/g, '_')}`;
    const opts = { ...props };
    if (entry.factory === 'GlassMorphMenu') { opts.button = "/* GlassCircle instance */"; opts.screenEl = "document.querySelector('#preview')"; }
    return `const { ${entry.factory} } = await import('/src/index.js');\nconst ${variable} = ${entry.factory}(stage, ${literal(opts)});\n${variable}?.el && document.querySelector('#preview').append(${variable}.el);`;
  }
  if (!entry.factory) {
    if (entry.id === 'useGlassStage') {
      const code = `import { useGlassStage } from 'liquid-glass-web/react';\n\nfunction StageStatus() {\n  const stage = useGlassStage();\n  return <output>{stage ? 'Ready' : 'Loading'}</output>;\n}`;
      return framework === 'Next.js' ? `'use client';\n\n${code}\n\nexport default StageStatus;` : code;
    }
    if (entry.id === 'useGlassDialog' || entry.id === 'useGlassSheet' || entry.id === 'useGlassToast') {
      const options = literal(entry.defaults.options), hook = entry.id;
      const factory = hook === 'useGlassDialog' ? 'Dialog' : hook === 'useGlassSheet' ? 'Sheet' : 'Toast';
      const code = `import { ${hook} } from 'liquid-glass-web/react';\n\nfunction OverlayExample() {\n  const [open] = ${hook}(${options});\n  return <button onClick={() => open()}>Open ${factory.toLowerCase()}</button>;\n}`;
      return framework === 'Next.js' ? `'use client';\n\n${code}\n\nexport default OverlayExample;` : code;
    }
    if (entry.id === 'provider') return "import { GlassProvider } from 'liquid-glass-web/react';\n\nexport default function App() { return <GlassProvider preset=\"crystal\" theme=\"light\">{children}</GlassProvider>; }";
    if (entry.id === 'theme' || entry.id === 'profiles') return "stage.setPreset('crystal');\nstage.setTheme('light');\nstage.setMotion('bouncy');";
    if (entry.id === 'speed') return 'stage.setSpeed(1.3);';
    if (entry.id === 'setClip') return 'stage.setClip(-1, 20, (rect) => ({ ...rect, h: 480 * stage.u, fade: 36 * stage.u }));';
    if (entry.id === 'ink') return 'stage.ink.watch(document.querySelector("#page"));\n// Surface ink adapts to the wall by default.';
    return entry.install;
  }
  const args = literal(props);
  if (framework === 'HTML / JS') return `const { ${entry.factory} } = await import('/src/index.js');\nconst sample = ${entry.factory}(stage, ${args});\ndocument.querySelector('#preview').append(sample.el ?? sample);`;
  if (framework === 'Next.js') return `'use client';\n\nimport { ${entry.factory} } from 'liquid-glass-web/react';\n\nexport default function ExamplePage() {\n  return <${entry.factory} {...${literal(props)}} />;\n}`;
  return `import { ${entry.factory} } from 'liquid-glass-web/react';\n\n<${entry.factory} {...${literal(props)} } />`;
}
export function promptFor(entry, tuned = {}) {
  const options = entry.options.map((o) => `${o.name}: ${o.type}; default ${literal(o.default)}${o.range ? `; range ${o.range}` : ''}`).join('\n');
  return `Implement ${entry.name} using liquid-glass-web.\nInstall: ${entry.install}\nImport: ${entry.import}\nOptions:\n${options || '(No component options.)'}\nExample:\n${codeFor(entry, 'React', tuned)}\nRules: wrap the application in GlassProvider; pass group: { opacity } when a pane fades; include the src/styles/glass.css stylesheet.`;
}
