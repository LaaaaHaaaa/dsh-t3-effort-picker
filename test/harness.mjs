/**
 * Test-only loader for the browser bundle, with real React and jsdom.
 * Runtime code stays dependency-free. Install the test-only packages
 * listed in test/README.md outside the plugin directory.
 */
import { createRequire } from 'node:module'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const pkg = resolve(here, '..')
// Tests use test-only dependencies installed outside the plugin. In this
// workspace they live in ../model-picker-work/tooling; elsewhere set the env var.
const tooling = process.env.T3EP_TEST_DEPS || resolve(pkg, '..', 'model-picker-work', 'tooling')
if (!existsSync(resolve(tooling, 'node_modules', 'jsdom'))) {
  throw new Error('Install test-only dependencies and set T3EP_TEST_DEPS (see test/README.md).')
}
const req = createRequire(resolve(tooling, 'package.json'))
const { JSDOM, VirtualConsole } = req('jsdom')
export const React = req('react')
export const ReactDOM = req('react-dom')
export const { createRoot } = req('react-dom/client')
export const { act } = React
export const sleep = ms => new Promise(r => setTimeout(r, ms))
export const flush = async (ms = 0) => { await act(async () => { await sleep(ms) }) }

/** Real jsdom document with an inert geometry shim. No component logic is mocked. */
export function makeDocument({ width = 1280, height = 900, platform = 'MacIntel', reduceMotion = false } = {}) {
  const errors = []
  const vc = new VirtualConsole()
  vc.on('jsdomError', e => errors.push(e))
  vc.on('error', e => errors.push(e))
  const dom = new JSDOM('<!doctype html><html><body><div id="fixture"></div><div id="composer"><button id="outside">Outside</button><textarea id="editor"></textarea></div></body></html>', {
    url: 'http://dsh.test/', pretendToBeVisual: true, virtualConsole: vc,
  })
  const win = dom.window, doc = win.document
  const storage = new Map()
  Object.defineProperty(win, 'innerWidth', { get: () => vp.w, configurable: true })
  Object.defineProperty(win, 'innerHeight', { get: () => vp.h, configurable: true })
  Object.defineProperty(win.navigator, 'platform', { value: platform, configurable: true })
  const vp = { w: width, h: height }
  win.matchMedia = query => ({ matches: reduceMotion && /reduced-motion/.test(query), media: query, addEventListener() {}, removeEventListener() {} })
  win.ResizeObserver = class { constructor(cb) { this.cb = cb } observe(node) { this.node = node } disconnect() {} }
  win.Element.prototype.scrollIntoView = function () {}
  win.Element.prototype.setPointerCapture = function (id) { this.__captured = id }
  win.Element.prototype.releasePointerCapture = function (id) { this.__captured = null }
  win.PointerEvent = class extends win.MouseEvent {
    constructor(type, init = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; this.pointerType = init.pointerType ?? 'mouse' }
  }
  let geometry = { left: 100, top: 400, width: 383, height: 30 }
  win.Element.prototype.getBoundingClientRect = function () {
    if (this.dataset?.t3ep === 'track') return { ...geometry, right: geometry.left + geometry.width, bottom: geometry.top + geometry.height }
    if (this.dataset?.t3epTrigger !== undefined) return this.isConnected ? { left: vp.w - 510, top: vp.h - 60, right: vp.w - 210, bottom: vp.h - 32, width: 300, height: 28 } : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
  }
  win.Element.prototype.getClientRects = function () { return this.isConnected && !this.hidden ? [this.getBoundingClientRect()] : [] }
  const nativeFocus = win.HTMLElement.prototype.focus
  win.HTMLElement.prototype.focus = function (opts) { if (!this.disabled) nativeFocus.call(this, opts) }
  Object.defineProperty(win, 'localStorage', { value: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  }, configurable: true })
  win.queueMicrotask = queueMicrotask
  win.requestAnimationFrame = callback => setTimeout(callback, 0)
  win.cancelAnimationFrame = id => clearTimeout(id)
  // Expose browser globals to the bundle in Node's test VM. Only these four
  // globals are needed; each is the actual jsdom object, never a fake.
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'Element', { value: win.Element, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'Node', { value: win.Node, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'HTMLButtonElement', { value: win.HTMLButtonElement, configurable: true, writable: true })
  return {
    dom, win, doc, mount: doc.getElementById('fixture'), out: doc.getElementById('outside'), editor: doc.getElementById('editor'),
    setTrackRect(rect) { geometry = { ...rect } },
    resize(w, h) { vp.w = w; vp.h = h; win.dispatchEvent(new win.Event('resize')) },
    cleanup() { envRoot?.unmount(); envRoot = undefined; for (const tag of doc.querySelectorAll('style[data-t3-effort-picker]')) tag.remove(); dom.window.close() },
  }
}

let envRoot
/** Load the actual bundle; its factory only receives React and ReactDOM. */
export function loadBundle(env, { hooks = {} } = {}) {
  const source = readFileSync(resolve(pkg, 'client.js'), 'utf8')
  let definition
  env.win.__ModuleLoader__ = { load(value) { definition = value } }
  // Run through Function with only the two browser module-table entries. The
  // closure gets real jsdom window/document from the Node global set above.
  const evaluate = new Function('require', 'window', 'document', source + '\n//# sourceURL=dsh-t3-effort-picker/client.js')
  evaluate(name => {
    if (name === 'react') return React
    if (name === 'react-dom') return ReactDOM
    throw new Error('unexpected runtime require: ' + name)
  }, env.win, env.doc)
  if (definition?.id !== 'dsh-t3-effort-picker') throw new Error('wrong bundle definition')
  const module = definition.factory(name => {
    if (name === 'react') return React
    if (name === 'react-dom') return ReactDOM
    throw new Error('unexpected runtime require: ' + name)
  })
  hooks.module = module
  const localeRegistered = hooks.localeRegistered ?? []
  if (hooks.applyOnly) return module
  let registered
  const registrations = []
  const ctx = {
    effect(fn) { fn() }, on() {},
    locale: {
      register(ns, dictionaries) { localeRegistered.push([ns, dictionaries]) },
      bind(ns) { return (key, vars = {}) => (localeRegistered.find(x => x[0] === ns)?.[1].en?.[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`)) },
    },
    slots: {
      inject(name, fn) { fn() },
      register(options, Component) {
        registrations.push({ name: options.name, options, Component })
        // Keep `registered` pointed at the primary model picker seat for existing tests.
        if (options.name === 'conversation.input.model') registered = [options, Component]
        else if (registered === undefined) registered = [options, Component]
      },
    },
    ...hooks.ctx,
  }
  module.apply(ctx)
  return { module, ctx, registered, registrations, localeRegistered }
}

/** Mount the registered component with props supplied by a host-like fixture. */
export async function mountPicker(env, { definition, injected, locked = false, t = key => key }) {
  const [, Component] = definition
  if (envRoot) { await act(async () => envRoot.unmount()); envRoot = undefined }
  envRoot = createRoot(env.mount)
  // Dispatch events natively rather than nesting act inside manual event
  // callbacks, which can leave React's scheduler awaiting an external event.
  await act(async () => {
    envRoot.render(React.createElement(Component, { locked, available: true, ...injected, t: (key, vars = {}) => t(key, vars) }))
    await sleep(0)
  })
}

export function key(env, name, opts = {}, target = env.win) {
  target.dispatchEvent(new env.win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...opts }))
}
export function pointer(env, target, type, init = {}) {
  target.dispatchEvent(new env.win.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, ...init }))
}
export const options = (env, page) => [...page.querySelectorAll('[role="option"]')]
export const rail = (env, page) => [...page.querySelectorAll('[data-t3ep-rail]')]
export const trigger = env => env.mount.querySelector('[data-t3ep-trigger]')
export const panel = env => env.doc.querySelector('[data-t3ep-dialog]')
export async function click(env, el) { if (!el) throw new Error('Missing element'); await act(async () => el.click()); await flush() }
export async function openMenu(env) { await click(env, trigger(env)); return panel(env) }
export function findOption(env, page, name) {
  return options(env, page).find(o => o.querySelector('.t3ep-model-name')?.textContent === name)
}
