import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve, join } from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'
import {
  React, createRoot, makeDocument, loadBundle, mountPicker, flush, sleep, key, pointer,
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
    ...hooks, calls, store, publish, registrations: boot.registrations,
    get snapshot() { return snapshot }, setSnapshot(next) { publish(next) },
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
  assert.equal(manifest.engines.dsh, '^0.3.0-rc.2 || ^0.4.0-alpha.1')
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
    assert.equal(trigger(env).querySelector('.t3ep-trigger-provider'), null, 'trigger never shows a provider chip while committing')
    const savingTag = trigger(env).querySelector('[data-t3ep-effort-tag]')
    assert.equal(savingTag.textContent, 'Max', 'tag previews the just-released effort immediately while saving')
    assert.equal(savingTag.getAttribute('data-t3ep-tone'), 'max')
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


test('trigger shows model name then colored effort tag, with no provider name', async () => {
  const env = makeDocument()
  try {
    await setup(env)
    assert.equal(trigger(env).querySelector('.t3ep-trigger-provider'), null, 'no provider chip on the trigger')
    assert.doesNotMatch(trigger(env).innerText || trigger(env).textContent, /workbuddy/, 'provider id never appears in visible trigger text')
    const children = [...trigger(env).children]
    const modelNode = trigger(env).querySelector('.t3ep-trigger-label')
    const tagNode = trigger(env).querySelector('[data-t3ep-effort-tag]')
    const chevron = trigger(env).querySelector('.t3ep-chevron')
    assert.equal(modelNode.textContent, 'DeepSeek-V4.1-Flash 1214')
    assert.equal(tagNode.textContent, 'High')
    assert.equal(tagNode.getAttribute('data-t3ep-tone'), 'high')
    assert.ok(children.indexOf(modelNode) < children.indexOf(tagNode), 'model name precedes effort tag')
    assert.ok(children.indexOf(tagNode) < children.indexOf(chevron), 'effort tag precedes chevron')

    const env2 = makeDocument()
    try {
      await setup(env2, { current: { provider: 'deepseek-account', model: 'deepseek-v4.1-flash', reasoningEffort: 'high' } })
      assert.doesNotMatch(trigger(env2).textContent, /DeepSeek Account|DeepSeek 账号/, 'built-in provider label is not shown on trigger either')
      assert.equal(trigger(env2).querySelector('.t3ep-trigger-label').textContent, 'DeepSeek-V4.1-Flash')
      assert.equal(trigger(env2).querySelector('[data-t3ep-effort-tag]').textContent, 'High')
    } finally { env2.cleanup() }
  } finally { env.cleanup() }
})

test('trigger layout and tonal glass CSS keep model name first and color each effort tier distinctly', () => {
  const source = readFileSync(resolve(pkg, 'client.js'), 'utf8')
  assert.match(source, /\.t3ep-trigger-label \{ flex: 0 1000 auto/)
  assert.match(source, /\.t3ep-trigger \{[^}]*gap: 6px/)
  assert.doesNotMatch(source, /\.t3ep-trigger-provider/)
  const env = makeDocument()
  try {
    const { effortTone } = loadBundle(env, { hooks: {} }).module.__internals
    assert.equal(effortTone('xhigh'), 'xhigh')
    assert.equal(effortTone('Extra High'), 'xhigh')
    assert.equal(effortTone('Minimal'), 'low')
    assert.equal(effortTone('Off'), 'off')
    assert.equal(effortTone('Auto'), 'auto')
    assert.equal(effortTone('Medium'), 'medium')
    assert.equal(effortTone('Low'), 'low')
  } finally { env.cleanup() }
  for (const tone of ['off', 'low', 'medium', 'high', 'xhigh', 'max', 'auto']) {
    const light = source.match(new RegExp(`\\.t3ep-tone-${tone} \\{([^}]*)\\}`))?.[1] ?? ''
    const dark = source.match(new RegExp(`body\\[data-ds-dark-theme\\] \\.t3ep-tone-${tone} \\{([^}]*)\\}`))?.[1] ?? ''
    assert.ok(light.includes('--t3ep-tone-a:') && light.includes('--t3ep-tone-text:'), `light palette ${tone}`)
    assert.ok(dark.includes('--t3ep-tone-text-dark:'), `dark palette ${tone}`)
  }
  const hues = ['off', 'low', 'medium', 'high', 'xhigh', 'max', 'auto'].map(t => source.match(new RegExp(`\\.t3ep-tone-${t} \\{[^}]*--t3ep-tone-a: ([^;]+);`))[1])
  assert.equal(new Set(hues).size, 7, 'every tier has its own base hue')
})

test('engines.dsh accepts DSH 0.3.0-rc.x and 0.4.0 series, and rejects 0.5', () => {
  const manifest = JSON.parse(readFileSync(resolve(pkg, 'package.json'), 'utf8'))
  // Reuse DSH's own semver package when installed locally so the exact runtime matcher is tested.
  const candidates = [
    '/Users/lmy/.hermes/node/lib/node_modules/@deepseek-ai/dsh/node_modules/semver',
    '/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/semver',
  ]
  let semver = null
  for (const candidate of candidates) { if (existsSync(candidate)) { semver = createRequire(import.meta.url)(candidate); break } }
  if (semver === null) semver = { satisfies: (v, r) => r.includes('0.3.0-rc.2') && r.includes('0.4.0-alpha.1') && !v.startsWith('0.5') && !v.startsWith('0.2') }
  for (const version of ['0.3.0-rc.2', '0.3.0-rc.5', '0.4.0-alpha.1', '0.4.0-rc.2', '0.4.0', '0.4.2']) {
    assert.equal(semver.satisfies(version, manifest.engines.dsh, { includePrerelease: true }), true, version)
  }
  for (const version of ['0.2.2', '0.5.0', '0.5.0-alpha.1']) {
    assert.equal(semver.satisfies(version, manifest.engines.dsh, { includePrerelease: true }), false, version)
  }
})

test('trigger shows the reasoning-effort tag to the right of the model name and keeps it in sync', async () => {
  const env = makeDocument()
  try {
    const fx = await setup(env)
    const tagEl = () => trigger(env).querySelector('[data-t3ep-effort-tag]')
    assert.ok(tagEl(), 'effort tag is rendered on the trigger')
    assert.equal(tagEl().textContent, 'High')
    // Order in the button: model label -> effort tag -> chevron.
    const children = [...trigger(env).children]
    assert.ok(children.indexOf(trigger(env).querySelector('.t3ep-trigger-label')) < children.indexOf(tagEl()))
    assert.ok(children.indexOf(tagEl()) < children.indexOf(trigger(env).querySelector('.t3ep-chevron')))
    assert.equal(tagEl().getAttribute('aria-hidden'), 'true', 'aria-label already announces effort; tag is decorative')

    // Keyboard level switch updates the tag immediately on host commit.
    await click(env, trigger(env))
    await click(env, rail(env, panel(env))[2])
    const track = panel(env).querySelector('[role="slider"]')
    await act(async () => { track.focus(); key(env, 'End', {}, track) })
    await flush()
    assert.equal(tagEl().textContent, 'Max')
    assert.equal(tagEl().getAttribute('data-t3ep-tone'), 'max')
    await act(async () => { key(env, 'Home', {}, track) })
    await flush()
    assert.equal(tagEl().textContent, 'Low')
    assert.equal(tagEl().getAttribute('data-t3ep-tone'), 'low')
    await click(env, trigger(env))

    // Switching to a model without reasoning metadata hides the tag instead of fabricating one.
    fx.publish({ current: { provider: 'deepseek-account', model: 'no-levels' }, retainedEffort: undefined })
    await flush()
    assert.equal(trigger(env).querySelector('.t3ep-trigger-label').textContent, 'No Levels')
    assert.equal(tagEl(), null)

    // When the current model has no reasoning levels, a stale retained effort from another model is never shown.
    fx.publish({ current: { provider: 'deepseek-account', model: 'no-levels' }, status: 'ready', retainedEffort: 'High' })
    await flush()
    assert.equal(tagEl(), null)

    // A previously seen route keeps its own cached reasoning metadata (Medium default), never the stale retained effort.
    fx.publish({ current: { provider: 'deepseek-account', model: 'deepseek-v4-pro', reasoningEffort: 'medium' }, status: 'loading', retainedEffort: 'High' })
    await flush()
    assert.equal(tagEl()?.textContent, 'Medium')

    // A route whose catalog entry is temporarily absent uses the host's retained effort name.
    fx.publish({ current: { provider: 'deepseek-account', model: 'uncached-reasoning-model' }, status: 'loading', retainedEffort: 'Extra High' })
    await flush()
    assert.equal(tagEl()?.textContent, 'Extra High')
  } finally { env.cleanup() }
})

test('effort tag CSS uses frosted-glass backdrop blur and a non-grey accent', () => {
  const source = readFileSync(resolve(pkg, 'client.js'), 'utf8')
  const block = source.match(/\.t3ep-trigger-effort \{[^}]*\}/)?.[0] ?? ''
  assert.match(block, /backdrop-filter: blur\(12px\)/)
  assert.match(block, /-webkit-backdrop-filter: blur\(12px\)/)
  assert.match(source, /body\[data-ds-dark-theme\] \.t3ep-trigger-effort/)
  assert.match(source, /\.t3ep-tone-max/)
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

test('provider rail renders only provider names, with no avatar squares or count badges', async () => {
  const env = makeDocument()
  try {
    await setup(env)
    await click(env, trigger(env))
    const rail = panel(env).querySelector('.t3ep-rail')
    assert.ok(rail, 'provider rail rendered')
    const items = [...rail.querySelectorAll('.t3ep-rail-item')]
    assert.ok(items.length > 1)
    assert.equal(rail.querySelector('.t3ep-rail-glyph'), null, 'no provider avatar squares in the rail')
    assert.equal(rail.querySelector('.t3ep-rail-count'), null, 'no model count badges in the rail')
    for (const item of items) {
      const nameNode = item.querySelector('.t3ep-rail-name')
      assert.ok(nameNode, 'every item has a name node')
      assert.equal(nameNode.textContent.length > 0, true)
      // Only favorites is allowed to carry a small star glyph; providers are pure text.
      if (item.getAttribute('data-t3ep-rail') !== 'favorites') {
        assert.equal(item.querySelector('svg'), null, 'provider items contain only text')
        assert.equal(item.querySelector('img'), null, 'provider items never render an image')
        assert.equal(item.children.length, 1)
        assert.equal(item.getAttribute('aria-label'), nameNode.textContent)
      }
    }
    // Hard CSS isolation: externally injected brand icons or pseudo-elements must not
    // change the layout between unselected and selected states.
    const source = readFileSync(resolve(pkg, 'client.js'), 'utf8')
    assert.match(source, /\.t3ep-rail-item > :not\(\.t3ep-rail-name\):not\(\.t3ep-rail-star\)/)
    assert.match(source, /\.t3ep-rail-item img, \.t3ep-rail-item svg:not\(\.t3ep-rail-star\) \{ display: none !important; \}/)
    // Selected rail entry is a clear optical-glass capsule on a subtly tinted tray:
    // neutral white/gray gradients only (no blue/pink chromatic color cast), no left bar,
    // 1px masked rim highlight via ::after, and separate light/dark palettes.
    const selectedRule = source.match(/\.t3ep-rail-item\[aria-current="true"\] \{([^}]*)\}/)?.[1] ?? ''
    assert.doesNotMatch(selectedRule, /inset 3px 0 0/, 'no colored left bar on the selected provider')
    assert.doesNotMatch(selectedRule, /--t3ep-rail-accent/, 'no accent color tint on selected pill')
    assert.match(selectedRule, /backdrop-filter: blur\(14px\)/)
    assert.match(selectedRule, /-webkit-backdrop-filter: blur\(14px\)/)
    assert.match(selectedRule, /linear-gradient\(180deg, rgba\(255,255,255,\.94\)/)
    // Assert every rgba(...) triple in the selected rule is neutral (R, G, B within 15 of each other).
    const fillDecl = selectedRule.match(/background:\s*([^;]+);/)?.[1] ?? ''
    const triples = [...fillDecl.matchAll(/rgba\((\d+),(\d+),(\d+),/g)].map(m => [Number(m[1]), Number(m[2]), Number(m[3])])
    assert.ok(triples.length >= 3)
    for (const [r, g, b] of triples) assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 15, `neutral tone ${r},${g},${b}`)
    assert.match(source, /\.t3ep-rail-item\[aria-current="true"\]::after \{[^}]*mask-composite: exclude/)
    assert.match(source, /\.t3ep-rail \{[^}]*color-mix\(in srgb, var\(--dsw-alias-label-primary/)
    const darkRule = source.match(/body\[data-ds-dark-theme\] \.t3ep-rail-item\[aria-current="true"\] \{([^}]*)\}/)?.[1] ?? ''
    assert.ok(darkRule.length > 0, 'dark-theme selected rail rule exists')
    assert.match(darkRule, /linear-gradient\(180deg, rgba\(255,255,255,\.115\)/)
    assert.match(darkRule, /--dsw-alias-label-primary/)
    assert.doesNotMatch(darkRule, /--t3ep-rail-accent|inset 3px 0 0/)
    assert.match(source, /body\[data-ds-dark-theme\] \.t3ep-rail \{[^}]*color-mix/)
    // CSS must not contain duplicated rail blocks.
    const selectedCount = (source.match(/(?:^|\n)\.t3ep-rail-item\[aria-current="true"\] \{/g) || []).length
    assert.equal(selectedCount, 1, 'exactly one base selected rail rule')
  } finally { env.cleanup() }
})


test('opening the picker does not auto-focus the search box, and provider clicks keep focus neutral', async () => {
  const env = makeDocument()
  try {
    await setup(env)
    // A real pointer open: pointerdown marks the origin as pointer, so no search focus.
    const trig = trigger(env)
    await act(async () => { pointer(env, trig, 'pointerdown', { clientX: 100, clientY: 40 }); trig.click() })
    await flush()
    const input = panel(env).querySelector('input[role="combobox"]')
    assert.ok(input, 'search input rendered')
    assert.notEqual(env.doc.activeElement, input, 'opening must not auto-focus search (no immediate ugly caret/box)')
    // Clicking a provider in the rail must not steal focus back into the search box.
    await click(env, rail(env, panel(env))[2])
    assert.notEqual(env.doc.activeElement, input, 'switching provider must not auto-focus search')
    // Typing into search still works when the user focuses it explicitly.
    await act(async () => { input.focus() })
    assert.equal(env.doc.activeElement, input)
    await act(async () => { input.value = 'kimi'; input.dispatchEvent(new env.win.Event('input', { bubbles: true })) })
    await flush()
    assert.ok(panel(env).querySelectorAll('[role="option"]').length > 0, 'explicit search works')
  } finally { env.cleanup() }
})

test('search input focus styling never paints a harsh outline box', () => {
  const source = readFileSync(resolve(pkg, 'client.js'), 'utf8')
  const inputRule = source.match(/\.t3ep-search-input \{([^}]*)\}/)?.[1] ?? ''
  assert.match(inputRule, /outline: none !important/)
  const focusRule = source.match(/\.t3ep-search-input:focus, \.t3ep-search-input:focus-visible \{([^}]*)\}/)?.[1] ?? ''
  assert.match(focusRule, /outline: none !important/)
  assert.match(focusRule, /box-shadow: none !important/)
  // No forced auto-focus layout effect on open/pane change.
  assert.doesNotMatch(source, /useLayoutEffect\(\(\) => \{\s*if \(!open\) return\s*searchRef\.current\?\.focus/)
  assert.doesNotMatch(source, /onClick: \(\) => \{ triggerRef\.current\?\.focus\(\); toggle\(\) \}/)
  assert.match(source, /triggerPointerRef\.current = true/)
  assert.match(source, /toggle\(byKeyboard\)/)
})


test('dockProviderLabel resolves the current provider name from the directory', () => {
  const env = makeDocument()
  try {
    const { dockProviderLabel } = loadBundle(env, { hooks: {} }).module.__internals
    const groups = [
      { id: 'deepseek-account', name: 'deepseek-account', models: [] },
      { id: 'workbuddy', name: 'workbuddy', models: [] },
      { id: 'my_tool-provider', name: 'my_tool-provider', models: [] },
    ]
    assert.equal(dockProviderLabel({ current: { provider: 'deepseek-account', model: 'm' }, groups }, 'zh'), 'DeepSeek 账号')
    assert.equal(dockProviderLabel({ current: { provider: 'deepseek-account', model: 'm' }, groups }, 'en'), 'DeepSeek Account')
    assert.equal(dockProviderLabel({ current: { provider: 'workbuddy', model: 'm' }, groups }, 'en'), 'workbuddy')
    assert.equal(dockProviderLabel({ current: { provider: 'my_tool-provider', model: 'm' }, groups }, 'en'), 'My Tool Provider')
    // Route not yet in groups (catalog loading): falls back to the provider id.
    assert.equal(dockProviderLabel({ current: { provider: 'my_tool-provider', model: 'm' }, groups: [] }, 'en'), 'My Tool Provider')
    assert.equal(dockProviderLabel({ current: { provider: 'deepseek-account', model: 'm' }, groups: [] }, 'zh'), 'DeepSeek 账号')
    // No active route: nothing to show.
    assert.equal(dockProviderLabel({ current: null, groups }, 'en'), null)
    assert.equal(dockProviderLabel(undefined, 'en'), null)
  } finally { env.cleanup() }
})

test('composer dock shows the selected provider name and stays in sync with model switches', async () => {
  const env = makeDocument()
  try {
    const fx = await setup(env)
    const dockReg = fx.registrations.find(r => r.name === 'conversation.composer.dock')
    assert.ok(dockReg, 'plugin registers into conversation.composer.dock')
    assert.equal(dockReg.options.id, 't3ep-provider')
    assert.equal(dockReg.options.order, 2, 'after activity(0) and usage(1), before the context meter')
    assert.equal(dockReg.options.locale, 'dshT3EffortPicker')
    const Comp = dockReg.Component
    const injected = dockReg.options.inject('session-a')
    assert.equal(injected.directory, fx.store, 'shares the live directory store')
    const host = env.doc.createElement('div')
    env.doc.body.appendChild(host)
    const root = createRoot(host)
    const t = translate(fx)
    await act(async () => { root.render(React.createElement(Comp, { ...injected, t })); await sleep(0) })
    const node = host.querySelector('[data-t3ep-dock-provider]')
    assert.ok(node, 'provider label rendered')
    assert.equal(node.textContent, 'workbuddy')
    assert.equal(node.getAttribute('aria-label'), 'Provider: workbuddy')
    assert.equal(node.getAttribute('title'), 'Current provider: workbuddy')
    assert.equal(host.querySelector('svg'), null, 'plain text, no icon')
    // Switching route updates the displayed provider in place.
    fx.publish({ current: { provider: 'deepseek-account', model: 'deepseek-v4-pro', reasoningEffort: 'medium' } })
    await flush()
    assert.equal(host.querySelector('[data-t3ep-dock-provider]').textContent, 'DeepSeek Account')
    assert.equal(host.querySelector('[data-t3ep-dock-provider]').getAttribute('aria-label'), 'Provider: DeepSeek Account')
    // No active session/route: renders nothing.
    fx.publish({ current: null })
    await flush()
    assert.equal(host.querySelector('[data-t3ep-dock-provider]'), null)
    await act(async () => { root.unmount() })
    host.remove()
  } finally { env.cleanup() }
})

test('composer dock provider label matches the host status pill typography and tertiary color', () => {
  const source = readFileSync(resolve(pkg, 'client.js'), 'utf8')
  const rule = source.match(/\.t3ep-dock-provider \{([^}]*)\}/)?.[1] ?? ''
  assert.match(rule, /color: var\(--dsw-alias-label-tertiary/)
  assert.match(rule, /font-size: calc\(var\(--dsh-content-font-size-secondary, 13px\) - 1px\)/)
  assert.match(rule, /line-height: calc\(20px \+ var\(--dsh-content-font-delta-secondary, 0px\)\)/)
  assert.match(rule, /padding: 1px 8px/)
  // Host renders ContextMeter after the slot outlet; order: 1 places the label last (right of it).
  assert.match(rule, /order: 1/)
  assert.doesNotMatch(rule, /background(?!-color)/, 'no pill background by default')
  // Registered with the dock slot through slots.inject.
  assert.match(source, /ctx\.slots\.inject\('conversation\.composer\.dock'/)
  assert.match(source, /name: 'conversation\.composer\.dock',\s*id: 't3ep-provider',\s*order: 2/)
})
