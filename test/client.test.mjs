import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import {
  React, makeDocument, loadBundle, mountPicker, flush, sleep, key, pointer,
  options, rail, trigger, panel, openMenu, click, act,
} from './harness.mjs'

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const levels = (...names) => names.map(n => ({ id: n.toLowerCase(), name: n }))
const model = (id, name, extra = {}) => ({ id, name, description: `id: ${id}`, ...extra })
const reasoning = (efforts, defaultEffort) => ({ efforts, defaultEffort })
const MANUAL = levels('Low', 'Medium', 'High', 'Max')

function catalog() {
  return [
    { id: 'deepseek-account', name: 'deepseek-account', models: [
      model('deepseek-v4.1-flash', 'DeepSeek-V4.1-Flash', { reasoning: reasoning(levels('Low', 'Medium', 'High', 'Max'), 'high') }),
      model('deepseek-v4-pro', 'DeepSeek-V4-Pro', { description: 'Complex coding', reasoning: reasoning(levels('Low', 'Medium', 'High', 'Max'), 'medium') }),
      model('no-levels', 'No Levels'),
    ] },
    { id: 'workbuddy', name: 'workbuddy', models: [
      model('deepseek-v4.1-flash-1214', 'DeepSeek-V4.1-Flash 1214', { reasoning: reasoning(levels('Low', 'Medium', 'High', 'Max'), 'high') }),
      model('kimi-k3.1-pro', 'Kimi K3.1 Pro', { reasoning: reasoning(levels('Low', 'Medium', 'High'), 'medium') }),
      model('minimax-m4', 'MiniMax-M4', { description: 'Multimodal', reasoning: reasoning(levels('Low', 'Medium', 'High', 'Max'), 'medium') }),
      model('glm-5.3-flash', 'GLM-5.3-Flash'),
    ] },
    { id: 'my_tool-provider', name: 'my_tool-provider', models: [
      model('qwen-max', 'Qwen-Max', { reasoning: reasoning([...levels('Low', 'Medium', 'High'), { id: 'auto', name: 'Auto' }], 'high') }),
      model('auto-only', 'Auto Only', { reasoning: reasoning(levels('Auto'), 'auto') }),
    ] },
  ]
}

const defaultCurrent = { provider: 'workbuddy', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'high' }

/** Host-like state and spy around one named seat, without importing host code. */
function fixture(env, {
  current = defaultCurrent, groups = catalog(), failures = [], onSelect, status, priority = -1, locked = false,
  session = 'session-a', favorites = [], loadError,
} = {}) {
  let snapshot = { current, groups, failures, status: status ?? 'ready', error: loadError ?? null }
  const listeners = new Set()
  const store = { getSnapshot: () => snapshot, subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener) } }
  const publish = next => { snapshot = { ...snapshot, ...next }; for (const fn of [...listeners]) fn() }
  const calls = { load: 0, select: [], loadFor: [], favorites: [], selectShouldThrow: null }
  for (const entry of favorites) env.win.localStorage.setItem('dsh.t3-effort-picker.favorites.v1', JSON.stringify(favorites))
  if (favorites.length) env.win.localStorage.setItem('dsh.t3-effort-picker.favorites.v1', JSON.stringify(favorites))
  const selectCalls = []
  let registration
  const hooks = {
    ctx: {
      sessions: {
        subagentAddress: id => id === session ? undefined : id === 'child' ? { mode: 'continuable' } : { mode: 'one-shot' },
      },
      modelDirectories: {
        directoryFor(id) {
          calls.loadFor.push(id)
          return {
            store,
            load: () => { calls.load += 1; return snapshot.error ? Promise.reject(new Error(snapshot.error)) : Promise.resolve(snapshot) },
            select(selection) {
              calls.select.push(selection)
              if (calls.selectShouldThrow) throw new Error(calls.selectShouldThrow)
              if (onSelect) return onSelect(selection, { publish, calls })
              // Successful host mock commits the selection to its directory.
              publish({ current: selection })
              return Promise.resolve({ ok: true, value: undefined })
            },
          }
        },
      },
    },
  }
  const boot = loadBundle(env, { hooks })
  registration = boot.registered
  hooks.injected = registration[0].inject(session)
  hooks.injected.language = 'en'
  hooks.component = registration[1]
  hooks.definition = registration
  hooks.translations = boot.localeRegistered[0]?.[1]
  return {
    ...hooks, calls, store, publish, get snapshot() { return snapshot }, setSnapshot(next) { publish(next) },
    // Host-side favorites changes are observable through the store.
    inject: hooks.injected,
  }
}

async function render(env, fx, overrides = {}) {
  await mountPicker(env, { definition: fx.definition, injected: fx.injected, locked: overrides.locked ?? false, t: key => fx.translations?.en?.[key]?.replace(/\{(\w+)\}/g, (_, k) => String(overrides.vars?.[k] ?? `{${k}}`)) ?? key })
  // Use the registered dictionary for accurate accessible names.
  return fx
}

/** Pick against the registered English dictionary. */
function translate(fx) {
  const t = (key, vars = {}) => (fx.translations?.en?.[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`))
  return t
}

async function setup(env, options, overrides = {}) {
  const fx = fixture(env, options)
  await mountPicker(env, { definition: fx.definition, injected: fx.injected, locked: overrides.locked ?? false, t: translate(fx) })
  return fx
}

const slider = env => panel(env).querySelector('[role="slider"]')
const preview = env => panel(env).querySelector('[data-t3ep="effort-preview"]')

test('bundle manifest declares a local web bundle and runtime is dependency-free', () => {
  const manifest = JSON.parse(readFileSync(resolve(pkg, 'package.json'), 'utf8'))
  assert.equal(manifest.name, 'dsh-t3-effort-picker')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.engines.dsh, '^0.3.0-rc.2')
  for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json', 'icon.svg']) assert.equal(existsSync(resolve(pkg, file)), true, file)
  const source = readFileSync(resolve(pkg, 'client.js'), 'utf8')
  assert.ok(!/\bimport\s+/.test(source.slice(source.indexOf('factory'))), 'no client imports outside the browser module table')
  assert.ok(!/document\.body\.appendChild/.test(source))
  for (const meta of ['en', 'zh']) {
    const m = JSON.parse(readFileSync(resolve(pkg, `locale/${meta}.json`), 'utf8')).meta
    assert.ok(m.title && m.description)
    assert.equal(m.detail, undefined)
  }
})

test('registers at -1, shadows only the model seat, and injects the shared directory and favorites', async () => {
  const env = makeDocument()
  try {
    const fx = fixture(env)
    assert.equal(fx.definition[0].priority, -1)
    assert.equal(fx.definition[0].name, 'conversation.input.model')
    assert.equal(fx.definition[0].locale, 'dshT3EffortPicker')
    assert.deepEqual(fx.injected.directory, fx.store)
    assert.deepEqual(fx.calls.loadFor, ['session-a'])
    assert.deepEqual(Object.keys(fx.translations), ['en', 'zh'])
    assert.equal(fx.injected.load(), undefined)
    assert.equal(fx.calls.load, 1)
  } finally { env.cleanup() }
})

test('effort model uses only advertised levels and handles Auto, Off, default, and no metadata', async () => {
  const env = makeDocument()
  const { resolveReasoning } = loadBundle(env, { hooks: {} }).module.__internals
  const r = (efforts, defaultEffort, selected, showOff = false, pending = false) =>
    resolveReasoning({ provider: 'deepseek-account', reasoning: { efforts, defaultEffort } }, selected, showOff, pending)
  let x = r(MANUAL, 'high', 'high')
  assert.equal(x.manualEnabled, true)
  assert.equal(x.committedIndex, 2)
  assert.equal(x.label, 'High')
  assert.deepEqual(x.levels.map(l => l.id), ['low', 'medium', 'high', 'max'])
  x = r(MANUAL, 'high', 'medium')
  assert.equal(x.label, 'Medium')
  assert.equal(x.committedIndex, 1)
  x = r([...MANUAL, { id: 'off', name: 'Off' }], 'high', 'low', true)
  assert.equal(x.levels.length, 5)
  assert.ok(x.manualEnabled)
  x = r([...MANUAL, { id: 'off', name: 'Off' }], 'high', 'low', false)
  assert.ok(x.levels.every(l => l.id !== 'off'), 'DeepSeek hides non-default Off')
  assert.equal(x.manualEnabled, true)
  x = r([...MANUAL, { id: 'off', name: 'Off' }], 'high', 'off', false)
  assert.ok(x.levels.some(l => l.id === 'off'), 'a saved Off remains visible so the current value can be shown honestly')
  x = r([{ id: 'off', name: 'Off' }], 'off', undefined)
  assert.deepEqual(x.levels.map(l => l.id), ['off'], 'an explicitly default Off remains reachable')
  x = r([...MANUAL, { id: 'auto', name: 'Auto' }], 'high', undefined)
  assert.equal(x.autoMode, false)
  assert.equal(x.manualEnabled, true)
  assert.ok(x.levels.every(l => l.id !== 'auto'))
  assert.equal(x.autoOption.id, 'auto')
  x = r([...MANUAL, { id: 'auto', name: 'Auto' }], 'high', 'auto')
  assert.equal(x.autoMode, true)
  assert.equal(x.manualEnabled, false, 'Auto has no writable detent')
  assert.equal(x.label, 'Auto')
  x = r([{ id: 'auto', name: 'Auto' }], 'auto', 'auto')
  assert.equal(x.autoMode, true)
  assert.equal(x.manualEnabled, false)
  x = r([{ id: 'provider', name: 'Provider' }], 'provider', 'provider')
  assert.equal(x.manualEnabled, false)
  x = r(undefined, undefined, undefined)
  assert.equal(x.hasDisplay, false)
  assert.equal(x.manualEnabled, false)
  x = r([], undefined, undefined)
  assert.equal(x.hasDisplay, false)
  x = r(MANUAL, 'high', 'high', false, true)
  assert.equal(x.pending, true)
  env.cleanup()
})

test('pointer maps within usable rail; outside and pending inputs cannot start a drag', async () => {
  const env = makeDocument()
  const { draftIndexAt } = loadBundle(env, { hooks: {} }).module.__internals
  const rect = { left: 100, width: 383 }
  const ctx = { manualEnabled: true, autoMode: false, pending: false }
  assert.equal(draftIndexAt(94, rect, ctx, 4), 0)
  assert.equal(draftIndexAt(100, rect, ctx, 4), 0)
  assert.equal(draftIndexAt(100 + 371 / 2 + 12, rect, ctx, 4), 2)
  assert.equal(draftIndexAt(700, rect, ctx, 4), 3)
  assert.equal(draftIndexAt(NaN, rect, ctx, 4), null)
  assert.equal(draftIndexAt(100, rect, { ...ctx, manualEnabled: false }, 4), null)
  assert.equal(draftIndexAt(100, rect, { ...ctx, autoMode: true }, 4), null)
  assert.equal(draftIndexAt(100, rect, { ...ctx, pending: true }, 4), null)
  assert.equal(draftIndexAt(100, rect, ctx, 0), null)
  env.cleanup()
})

test('slider drag previews continuously but submits nothing until release', async () => {
  const env = makeDocument()
  try {
    let finish
    const fx = await setup(env, {
      onSelect: (sel, { publish }) => new Promise(resolve => { finish = () => { publish({ current: sel }); resolve({ ok: true }) } }),
    })
    await click(env, trigger(env))
    await click(env, rail(env, panel(env))[2]) // current WorkBuddy row is High
    const page = panel(env)
    assert.equal(slider(env).getAttribute('aria-valuenow'), '2')
    assert.equal(preview(env).textContent, 'High')
    env.setTrackRect({ left: 100, top: 400, width: 383 })
    env.resize(1280, 900)
    await flush()
    const track = slider(env)
    await act(async () => { pointer(env, track, 'pointerdown', { clientX: 100 }) })
    assert.equal(preview(env).textContent, 'Low')
    assert.equal(fx.calls.select.length, 0, 'no submit on pointerdown')
    await act(async () => { pointer(env, track, 'pointermove', { clientX: 222 }) })
    assert.equal(preview(env).textContent, 'Medium')
    assert.equal(fx.calls.select.length, 0, 'no submit while dragging')
    await act(async () => { pointer(env, env.win, 'pointermove', { clientX: 345 }) })
    assert.equal(preview(env).textContent, 'High')
    await act(async () => { pointer(env, env.win, 'pointermove', { clientX: 600 }) })
    assert.equal(preview(env).textContent, 'Max')
    assert.equal(slider(env).getAttribute('aria-valuetext'), 'Max')
    assert.equal(fx.calls.select.length, 0, 'no submit before release')
    await act(async () => { pointer(env, env.win, 'pointerup', { clientX: 600, buttons: 0 }) })
    assert.equal(fx.calls.select.length, 1)
    assert.deepEqual(fx.calls.select[0], { provider: 'workbuddy', model: 'deepseek-v4.1-flash-1214', reasoningEffort: 'max' })
    assert.ok(trigger(env).querySelector('.t3ep-trigger-provider'), 'trigger still shows the provider chip while committing')
    assert.equal(panel(env) !== null, true, 'slider change leaves the panel open')
    assert.equal(slider(env).getAttribute('aria-disabled'), 'true', 'pending commit is visibly locked')
    await act(async () => { finish(); await sleep(0) })
    await flush()
    assert.equal(preview(env).textContent, 'Max')
    assert.equal(panel(env).querySelector('.t3ep-effort-intent')?.textContent ?? '', '')
  } finally { env.cleanup() }
})

test('pointercancel and lost capture cancel gesture without committing or moving committed value', async () => {
  for (const endType of ['pointercancel', 'lostpointercapture']) {
    const env = makeDocument()
    try {
      const fx = await setup(env)
      await click(env, trigger(env))
      await click(env, rail(env, panel(env))[2])
      env.setTrackRect({ left: 100, top: 400, width: 383 })
      env.resize(1280, 900)
      await flush()
      const track = slider(env)
      await act(async () => { pointer(env, track, 'pointerdown', { clientX: 470 }) })
      assert.equal(preview(env).textContent, 'Max')
      await act(async () => { pointer(env, endType === 'lostpointercapture' ? track : env.win, endType, { clientX: 470, pointerId: 1 }) })
      assert.equal(fx.calls.select.length, 0, endType)
      assert.equal(preview(env).textContent, 'High', endType)
      assert.equal(slider(env).getAttribute('aria-valuenow'), '2', endType)
    } finally { env.cleanup() }
  }
})

test('slider keyboard: arrows, Home/End commit one level each; speed standards remain native', async () => {
  const env = makeDocument()
  try {
    const fx = await setup(env)
    await click(env, trigger(env))
    await click(env, rail(env, panel(env))[2])
    const track = slider(env)
    await act(async () => { track.focus() })
    assert.equal(env.doc.activeElement, track)
    for (const [k, value] of [['ArrowLeft', 'medium'], ['End', 'max'], ['Home', 'low'], ['ArrowRight', 'medium']]) {
      const oldCount = fx.calls.select.length
      await act(async () => { key(env, k, {}, track) })
      await flush()
      assert.equal(fx.calls.select.at(-1)?.reasoningEffort, value, k)
      assert.equal(fx.calls.select.length, oldCount + 1, k)
    }
    assert.equal(fx.calls.select.length, 4)
    // At the ends, keys must not repeat writes.
    await act(async () => { key(env, 'End', {}, track) }); await flush()
    const settled = fx.calls.select.length
    await act(async () => { key(env, 'ArrowRight', {}, track) }); await flush()
    assert.equal(fx.calls.select.length, settled, 'ArrowRight at the maximum is a no-op')
    await act(async () => { key(env, 'Escape', {}, track) })
    assert.equal(env.doc.activeElement, trigger(env))
    assert.ok(panel(env) !== null, 'first Escape leaves the slider for trigger, not close')
  } finally { env.cleanup() }
})

test('failed effort change announces error, never lies, and leaves panel open', async () => {
  const env = makeDocument()
  try {
    let attempt = 0
    const fx = await setup(env, {
      onSelect: (sel, { publish }) => { attempt += 1; if (attempt === 1) return Promise.resolve({ ok: false, error: { code: 'session/writer-held', message: 'busy' } }); publish({ current: sel }); return Promise.resolve({ ok: true }) },
    })
    await click(env, trigger(env))
    await click(env, rail(env, panel(env))[2])
    await act(async () => { slider(env).focus(); key(env, 'End', {}, slider(env)) })
    await flush()
    assert.equal(trigger(env).querySelector('.t3ep-trigger-label').textContent, 'DeepSeek-V4.1-Flash 1214')
    assert.match(env.mount.querySelector('[role="alert"]').textContent, /already in use/)
    assert.equal(preview(env).textContent, 'High')
    assert.ok(panel(env) !== null)
    assert.ok(!slider(env).getAttribute('aria-disabled'))
    await act(async () => { key(env, 'End', {}, slider(env)) })
    await flush()
    assert.equal(fx.calls.select.length, 2)
    assert.equal(trigger(env).querySelector('.t3ep-trigger-label').textContent, 'DeepSeek-V4.1-Flash 1214')
    // The harness stores committed effort on the selection, not one field elsewhere.
    assert.equal(fx.snapshot.current.reasoningEffort, 'max')
    assert.equal(preview(env).textContent, 'Max')
  } finally { env.cleanup() }
})

test('a slow first effort response cannot overwrite a second response', async () => {
  const env = makeDocument()
  try {
    const pending = []
    const fx = await setup(env, { onSelect: (sel, { publish }) => new Promise(resolve => pending.push(() => { publish({ current: sel }); resolve({ ok: true }) })) })
    await click(env, trigger(env)); await click(env, rail(env, panel(env))[2])
    await act(async () => { key(env, 'Home', {}, slider(env)) })
    await act(async () => { pending[0](); await sleep(0) })
    await flush()
    await act(async () => { key(env, 'End', {}, slider(env)) })
    assert.equal(fx.calls.select.length, 2)
    await act(async () => { pending[1](); await sleep(0) })
    await flush()
    assert.equal(fx.snapshot.current.reasoningEffort, 'max')
    assert.equal(preview(env).textContent, 'Max')
  } finally { env.cleanup() }
})

test('Auto can be toggled on a route advertising it and pointer dragging never submits', async () => {
  const env = makeDocument()
  try {
    const fx = await setup(env, { current: { provider: 'my_tool-provider', model: 'qwen-max', reasoningEffort: 'high' } })
    await click(env, trigger(env)); await click(env, rail(env, panel(env))[3])
    const auto = panel(env).querySelector('.t3ep-auto')
    assert.ok(auto)
    assert.equal(auto.getAttribute('aria-pressed'), 'false')
    await click(env, auto)
    await flush()
    assert.deepEqual(fx.calls.select.at(-1), { provider: 'my_tool-provider', model: 'qwen-max', reasoningEffort: 'auto' })
    assert.match(trigger(env).getAttribute('aria-label'), /reasoning effort Auto/)
    assert.equal(preview(env).textContent, 'Auto')
    env.setTrackRect({ left: 100, top: 400, width: 383 }); env.resize(1280, 900); await flush()
    await act(async () => { pointer(env, slider(env), 'pointerdown', { clientX: 300 }) })
    await act(async () => { pointer(env, env.win, 'pointerup', { clientX: 300 }) })
    await flush()
    assert.equal(fx.calls.select.length, 1)
    assert.equal(preview(env).textContent, 'Auto')
    await act(async () => { slider(env).focus(); key(env, 'ArrowRight', {}, slider(env)) })
    assert.equal(fx.calls.select.length, 1)
    // Auto mode keeps the drag visual-only. Selecting a manual level through
    // the same advertised list requires a deliberate model-menu choice; the
    // compact control toggles into Auto but does not guess a manual level.
    assert.equal(preview(env).textContent, 'Auto')
  } finally { env.cleanup() }
})

test('Auto-only route presents a visible decorative level but cannot commit anything', async () => {
  const env = makeDocument()
  try {
    const fx = await setup(env, { current: { provider: 'my_tool-provider', model: 'auto-only', reasoningEffort: 'auto' } })
    await click(env, trigger(env)); await click(env, rail(env, panel(env))[3])
    assert.equal(preview(env).textContent, 'Auto')
    env.setTrackRect({ left: 100, top: 400, width: 383 }); env.resize(1280, 900); await flush()
    await act(async () => { pointer(env, slider(env), 'pointerdown', { clientX: 110 }) })
    await act(async () => { pointer(env, env.win, 'pointerup', { clientX: 110 }) })
    await flush()
    assert.equal(fx.calls.select.length, 0)
    assert.equal(preview(env).textContent, 'Auto')
  } finally { env.cleanup() }
})

test('Off preferences follow default handling without inventing options', async () => {
  const env = makeDocument()
  try {
    const groups = [{ id: 'deepseek-account', name: 'deepseek-account', models: [model('off-route', 'Off Route', { reasoning: reasoning([...MANUAL, { id: 'off', name: 'Off' }], 'off') }), model('normal', 'Normal', { reasoning: reasoning(MANUAL, 'high') })] }]
    const fx = await setup(env, { groups, current: { provider: 'deepseek-account', model: 'off-route' } })
    await click(env, trigger(env)); await click(env, rail(env, panel(env))[1])
    assert.equal(preview(env).textContent, 'Off')
    fx.publish({ current: { provider: 'deepseek-account', model: 'normal', reasoningEffort: 'high' } })
    await flush(20)
    assert.equal(preview(env).textContent, 'High')
    assert.equal(panel(env).querySelectorAll('.t3ep-tick').length, 4, 'non-default Off is hidden for this route')
  } finally { env.cleanup() }
})

test('empty and failure states are announced with retry, successful retry restores list', async () => {
  const env = makeDocument()
  try {
    const fx = await setup(env, { groups: [], current: null, status: 'ready', loadError: 'host unavailable' })
    // directory.load rejection is caught by slot's load helper; empty hosts still show an empty state.
    await click(env, trigger(env))
    let p = panel(env)
    assert.match(p.textContent, /No models available/)
    fx.publish({ current: null, groups: catalog(), status: 'ready', error: null, failures: [{ id: 'workbuddy', name: 'workbuddy', message: 'timeout' }] })
    await flush()
    p = panel(env)
    assert.match(p.textContent, /workbuddy couldn’t load: timeout/)
    assert.ok(p.querySelector('.t3ep-retry'))
    await click(env, rail(env, p)[1])
    p = panel(env)
    assert.equal(options(env, p).length, 3, 'usable groups remain usable')
    await click(env, p.querySelector('.t3ep-retry'))
    assert.equal(fx.calls.load, 2)
    fx.publish({ failures: [] })
    await flush()
    assert.equal(panel(env).querySelector('.t3ep-alert'), null)
  } finally { env.cleanup() }
})


test('trigger pill shows the provider full name instead of initials', async () => {
  const env = makeDocument()
  try {
    await setup(env)
    const chip = trigger(env).querySelector('.t3ep-trigger-provider')
    assert.ok(chip, 'provider chip is rendered in the trigger')
    assert.equal(chip.textContent, 'workbuddy', 'full provider name, not "WO"')
    assert.equal(chip.textContent.length > 2, true)
    assert.equal(trigger(env).querySelector('.t3ep-glyph'), null, 'no initials square left behind')
    // The model name still renders next to it, and the chip is announced through the button label.
    assert.equal(trigger(env).querySelector('.t3ep-trigger-label').textContent, 'DeepSeek-V4.1-Flash 1214')
    assert.match(trigger(env).getAttribute('aria-label'), /DeepSeek-V4.1-Flash 1214/)

    // A known built-in provider keeps its localized full label in the trigger too.
    const env2 = makeDocument()
    try {
      await setup(env2, { current: { provider: 'deepseek-account', model: 'deepseek-v4.1-flash', reasoningEffort: 'high' } })
      const chip2 = trigger(env2).querySelector('.t3ep-trigger-provider')
      assert.equal(chip2.textContent, 'DeepSeek Account')
    } finally { env2.cleanup() }
  } finally { env.cleanup() }
})

test('trigger CSS lets the model name shrink first so the provider name stays readable', () => {
  const source = readFileSync(resolve(pkg, 'client.js'), 'utf8')
  assert.match(source, /\.t3ep-trigger-provider \{[^}]*white-space: nowrap/)
  assert.match(source, /\.t3ep-trigger-label \{ flex: 0 1000 auto/)
  assert.match(source, /\.t3ep-trigger-provider \{ flex: 0 1 auto/)
})

test('only the current model keeps a persistent row background; other rows stay unshaded', async () => {
  const env = makeDocument()
  try {
    await setup(env)
    await click(env, trigger(env))
    await click(env, rail(env, panel(env))[2]) // workbuddy pane, current row inside it
    const rows = options(env, panel(env)).map(o => o.closest('[data-t3ep-row]'))
    assert.ok(rows.length >= 2)
    const selected = rows.filter(r => r.classList.contains('t3ep-selected'))
    const active = rows.filter(r => r.classList.contains('t3ep-active'))
    assert.equal(selected.length, 1, 'exactly the current model row is shaded')
    assert.equal(selected[0].querySelector('.t3ep-model').getAttribute('aria-selected'), 'true')
    assert.equal(active.length, 0, 'no keyboard target without arrow navigation')
    for (const row of rows.filter(r => !r.classList.contains('t3ep-selected'))) {
      assert.equal(row.className.includes('t3ep-active'), false, row.textContent)
    }
  } finally { env.cleanup() }
})

test('pointer movement over rows never leaves a stale shaded row behind', async () => {
  const env = makeDocument()
  try {
    await setup(env)
    await click(env, trigger(env))
    await click(env, rail(env, panel(env))[2])
    const rows = options(env, panel(env)).map(o => o.closest('[data-t3ep-row]'))
    const unselected = rows.find(r => !r.classList.contains('t3ep-selected'))
    assert.ok(unselected)
    await act(async () => { pointer(env, unselected, 'pointermove', { clientX: 700, clientY: 500 }) })
    await flush()
    assert.equal(unselected.classList.contains('t3ep-active'), false, 'pointer move must not pin the highlight')
    assert.equal(unselected.classList.contains('t3ep-selected'), false, 'pointer move must not mark it selected')
    // Moving away also leaves nothing behind.
    await act(async () => { pointer(env, panel(env).querySelector('.t3ep-list'), 'pointermove', { clientX: 700, clientY: 100 }) })
    await flush()
    assert.equal(rows.filter(r => r.classList.contains('t3ep-active')).length, 0)
  } finally { env.cleanup() }
})

test('keyboard arrows show a transient outline on the target row and pointer movement clears it', async () => {
  const env = makeDocument()
  try {
    await setup(env)
    await click(env, trigger(env))
    await click(env, rail(env, panel(env))[2])
    const input = panel(env).querySelector('input[role="combobox"]')
    input.focus()
    await act(async () => { key(env, 'ArrowDown', {}, input) })
    await flush()
    let rows = options(env, panel(env)).map(o => o.closest('[data-t3ep-row]'))
    let active = rows.filter(r => r.classList.contains('t3ep-active'))
    assert.equal(active.length, 1, 'exactly one keyboard target')
    assert.equal(active[0].classList.contains('t3ep-selected'), false, 'the outline lands on a non-selected row')
    assert.equal(input.getAttribute('aria-activedescendant'), active[0].querySelector('.t3ep-model').id)
    // A pointer move means the user is using the mouse again: drop the outline.
    await act(async () => { pointer(env, panel(env).querySelector('.t3ep-list'), 'pointermove', { clientX: 700, clientY: 500 }) })
    await flush()
    rows = options(env, panel(env)).map(o => o.closest('[data-t3ep-row]'))
    assert.equal(rows.filter(r => r.classList.contains('t3ep-active')).length, 0, 'pointer movement clears keyboard highlight')
    // The current model row keeps its own shading.
    assert.equal(rows.filter(r => r.classList.contains('t3ep-selected')).length, 1)
  } finally { env.cleanup() }
})

test('row CSS shades only the selected model persistently; the keyboard target uses an outline', () => {
  const source = readFileSync(resolve(pkg, 'client.js'), 'utf8')
  assert.match(source, /\.t3ep-row\.t3ep-selected \{ background: color-mix/)
  assert.match(source, /\.t3ep-row\.t3ep-active \{ box-shadow: inset/)
  assert.doesNotMatch(source, /\.t3ep-row\.t3ep-active[^}]*background:/)
  assert.match(source, /@media \(hover: hover\) \{\s*\.t3ep-row:hover/)
})

test('meta+shift+M toggles the picker while the composer editor owns focus; inactive keys do no writes', async () => {
  const env = makeDocument()
  try {
    const fx = await setup(env)
    env.editor.focus()
    await act(async () => { key(env, 'M', { metaKey: true, shiftKey: true, code: 'KeyM' }, env.editor); await sleep(20) })
    await flush(20)
    assert.ok(panel(env), 'chord opens, even from the editor')
    assert.equal(fx.calls.select.length, 0)
    await act(async () => { key(env, 'M', { metaKey: true, shiftKey: true, code: 'KeyM' }, env.editor); await sleep(20) })
    await flush(20)
    assert.equal(panel(env), null, 'chord closes')
    assert.equal(fx.calls.select.length, 0)
    // Without Shift, Meta+M is left for the host: it must not toggle the card.
    await act(async () => { key(env, 'm', { metaKey: true, code: 'KeyM' }, env.editor); await sleep(20) })
    assert.equal(panel(env), null)
  } finally { env.cleanup() }
})

test('search result and provider rail use explicit labels with correct layout counts', async () => {
  const env = makeDocument()
  try {
    const { providerName, providerInitials, scoreModel } = loadBundle(env, { hooks: {} }).module.__internals
    assert.equal(providerName('my_tool-provider', 'my_tool-provider'), 'My Tool Provider')
    assert.equal(providerName('workbuddy', 'workbuddy'), 'workbuddy')
    assert.equal(providerName('Any Name', 'any'), 'Any Name')
    assert.equal(providerName('deepseek-account', 'deepseek-account'), 'DeepSeek Account')
    assert.equal(providerInitials('DeepSeek Account'), 'DA')
    assert.equal(providerInitials('My Tool Provider'), 'MT')
    assert.equal(providerInitials('通义千问'), '通')
    const row = { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro', provider: 'p', providerName: 'Provider', favorite: false }
    assert.ok(scoreModel({ ...row, favorite: true }, 'pro') < scoreModel(row, 'pro'))
    assert.equal(scoreModel(row, 'zzzz'), null)
    assert.equal(scoreModel(row, ''), 0)
  } finally { env.cleanup() }
})

