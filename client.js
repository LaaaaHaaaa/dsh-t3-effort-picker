/**
 * T3-shaped model picker with an inline, Codex-style reasoning effort slider.
 *
 * Layout and interaction borrow from dsh-t3-model-picker (MIT, yusufameri):
 * a left rail labeled with providers and model counts, a borderless search
 * field, provider-grouped model rows, persistent favorites, and jump chords.
 * The effort slider borrows the continuous drag / release principle and
 * stepped keyboard interaction from dsh-codex-effort-slider (MIT,
 * Microqian2th). Both projects' license notices are in licenses/.
 *
 * This is a web-side occupant of `conversation.input.model` at priority -1.
 * It reads the SAME per-session ModelDirectory as the built-in composer and
 * the /model popup. It does not cache a catalog or invent provider metadata:
 * a model only gets effort choices when the host advertises them.
 */
window.__ModuleLoader__.load({
  id: 'dsh-t3-effort-picker',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const {
      useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
      useSyncExternalStore,
    } = React

    const NS = 'dshT3EffortPicker'
    const FAVORITES_KEY = 'dsh.t3-effort-picker.favorites.v1'
    const PANEL_WIDTH = 596
    const PANEL_HEIGHT = 442
    const PANEL_MARGIN = 10
    const JUMP_COUNT = 9
    const FAVORITE_BOOST = 22
    const TICK_INTERVAL_MS = 350
    const DEEPSEEK_PROVIDERS = new Set(['deepseek-account', 'deepseek-official'])
    const FALLBACK_ACCENTS = ['#6fa8ff', '#d59665', '#69c3a6', '#b28bdb', '#d98b9c', '#66b8d6', '#b5b46b', '#9995dd']

    const EN = {
      'trigger.fallback': 'Select model',
      'trigger.loading': 'Loading models…',
      'trigger.aria': 'Select model, current {model}',
      'trigger.ariaEffort': 'Select model, current {model}, reasoning effort {effort}',
      'trigger.unavailable': 'Unavailable',
      'trigger.effortTag': 'Reasoning effort {effort}',
      'dock.provider.aria': 'Provider: {provider}',
      'dock.provider.title': 'Current provider: {provider}',
      'search.placeholder': 'Search models…',
      'search.hint': 'Name or model ID',
      'search.aria': 'Search models',
      'search.clear': 'Clear search',
      'panel.aria': 'Model and reasoning effort picker',
      'rail.aria': 'Providers',
      'rail.title': 'PROVIDERS',
      'rail.favorites': 'Favorites',
      'favorite.add': 'Add {model} to favorites',
      'favorite.remove': 'Remove {model} from favorites',
      'favorite.saveGroupMark': 'Save {model} to favorites',
      'empty.models': 'No models found',
      'empty.favorites': 'No favorites yet',
      'empty.favoritesHint': 'Use a star to save a model here.',
      'empty.noModels': 'No models available',
      'empty.noModelsHint': 'Add a configured provider, then reopen this picker.',
      'empty.queryHint': 'Try a model name, model ID, or provider name.',
      'empty.clear': 'Clear search',
      'status.loading': 'Loading models…',
      'error.load': 'Couldn’t load models: {message}',
      'error.action': 'Couldn’t switch selection: {message}',
      'error.sessionInUse': 'This session is already in use, possibly by another DSH instance. Quit the other DSH instances and try again.',
      'action.retry': 'Retry',
      'warning.groupLoad': '{name} couldn’t load: {message}',
      'group.models': '{count}',
      'shortcut.aria': 'Shortcut {label}',
      'group.label': '{name}, {count} models',
      'effort.title': 'Reasoning strength',
      'effort.aria': 'Reasoning effort',
      'effort.default': 'Default',
      'effort.auto': 'Auto',
      'effort.autoHelp': 'Use the model’s automatic reasoning effort',
      'effort.autoUnavailable': 'This model doesn’t advertise Auto reasoning',
      'effort.carryHint': 'Drag to choose. Release to apply.',
      'effort.pending': 'Applying {effort}…',
      'effort.unsupported': 'This model doesn’t advertise reasoning levels.',
      'effort.offWarning': 'Off disables thinking.',
      'effort.sliderHint': 'Arrow keys choose a level; Home and End go to the ends.',
      'effort.railHint': 'Select a provider or press Tab to search.',
    }

    const ZH = {
      'trigger.fallback': '选择模型',
      'trigger.loading': '正在加载模型…',
      'trigger.aria': '选择模型，当前 {model}',
      'trigger.ariaEffort': '选择模型，当前 {model}，推理强度 {effort}',
      'trigger.unavailable': '不可用',
      'trigger.effortTag': '{model} · 推理强度 {effort}',
      'dock.provider.aria': '当前渠道商：{provider}',
      'dock.provider.title': '当前渠道商：{provider}',
      'search.placeholder': '搜索模型…',
      'search.hint': '名称或模型 ID',
      'search.aria': '搜索模型',
      'search.clear': '清空搜索',
      'panel.aria': '模型与推理强度选择器',
      'rail.aria': '渠道商',
      'rail.title': '渠道商',
      'rail.favorites': '收藏',
      'favorite.add': '收藏 {model}',
      'favorite.remove': '取消收藏 {model}',
      'favorite.saveGroupMark': '将 {model} 存为收藏',
      'empty.models': '没有找到匹配的模型',
      'empty.favorites': '还没有收藏的模型',
      'empty.favoritesHint': '点击模型行右侧的星标，将常用模型放在这里。',
      'empty.noModels': '暂无可用模型',
      'empty.noModelsHint': '配置模型渠道后，重新打开模型选择器。',
      'empty.queryHint': '试试模型名称、模型 ID 或渠道商名称。',
      'empty.clear': '清空搜索',
      'status.loading': '正在加载模型…',
      'error.load': '模型目录加载失败：{message}',
      'error.action': '切换未成功：{message}',
      'error.sessionInUse': '当前会话正被其他 DSH 实例占用，请退出其他实例后重试。',
      'action.retry': '重试',
      'warning.groupLoad': '{name} 加载失败：{message}',
      'group.models': '{count}',
      'shortcut.aria': '快捷键 {label}',
      'group.label': '{name}，{count} 个模型',
      'effort.title': '推理强度',
      'effort.aria': '推理强度',
      'effort.default': '默认',
      'effort.auto': 'Auto',
      'effort.autoHelp': '使用模型自动选择的推理强度',
      'effort.autoUnavailable': '当前模型未提供 Auto 推理档位',
      'effort.carryHint': '拖动选择，松手生效。',
      'effort.pending': '正在应用 {effort}…',
      'effort.unsupported': '当前模型未提供可调节的推理档位。',
      'effort.offWarning': 'Off 会关闭思考。',
      'effort.sliderHint': '方向键逐档选择，Home 和 End 到达两端。',
      'effort.railHint': '选择渠道商，或按 Tab 移入搜索。',
    }

    // ------------------------------------------------------------ pure model

    const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : ''
    const keyOf = (provider, model) => `${provider}\u0000${model}`
    const clamp01 = value => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0))
    const mod = (n, m) => ((n % m) + m) % m

    /**
     * Compact reasoning-effort label placed after the model name on the
     * composer trigger. Only non-empty effort names are shown; models that do
     * not advertise reasoning metadata never get a fabricated tag.
     */
    function triggerEffortTag(label) {
      if (label === undefined || label === null) return null
      const text = String(label).trim()
      return text.length === 0 ? null : text
    }

    /** Reasoning-level buckets used only for presentation (color / glass tint). */
    const EFFORT_TONES = [
      ['off', /^(off|none|disabled|关闭|关|禁用)$/u],
      ['auto', /^(auto|automatic|自动)$/u],
      ['xhigh', /^(xhigh|extrahigh|veryhigh|extreme|极高|超高)$/u],
      ['max', /^(max|maximum|ultra|highest|最高|最大)$/u],
      ['high', /^(high|高)$/u],
      ['medium', /^(medium|med|middle|中|中等)$/u],
      ['low', /^(minimal|min|low|light|最低|低)$/u],
      ['default', /^(default|默认)$/u],
    ]

    /**
     * Map any advertised effort name or id to one of the display tones.
     * Unknown names fall back to the neutral tone rather than guessing a level.
     */
    function effortTone(label) {
      if (label === undefined || label === null) return 'default'
      const key = String(label).trim().toLowerCase().replace(/[\s_-]+/gu, '')
      if (key.length === 0) return 'default'
      for (const [tone, pattern] of EFFORT_TONES) if (pattern.test(key)) return tone
      return 'default'
    }

    /**
     * Provider display name for the composer dock pill. Reads the route's
     * provider group from the live directory when loaded, falling back to the
     * route's provider id while the catalog is still loading.
     */
    function dockProviderLabel(state, language = 'en') {
      const current = state?.current
      if (current === null || current === undefined) return null
      const group = (state.groups ?? []).find(item => item.id === current.provider)
      const name = group === undefined ? providerName(undefined, current.provider, language)
        : providerName(group.name, group.id, language)
      const text = String(name ?? '').trim()
      return text.length > 0 ? text : null
    }

    /** Provider display names for the two built-in routes; raw ids still select. */
    const ACCOUNT_NAMES = { en: 'DeepSeek Account', zh: 'DeepSeek 账号' }
    function providerName(name, id, language = 'en') {
      if (id === 'deepseek-account') return language === 'zh' ? ACCOUNT_NAMES.zh : ACCOUNT_NAMES.en
      const value = String(name || id || '')
      return /^[a-z0-9]+(?:[_-][a-z0-9]+)*$/u.test(value) && /[_-]/u.test(value)
        ? value.split(/[_-]+/u).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
        : value
    }

    /** A short provider mark. Initials of the display label, not a brand claim. */
    function providerInitials(name) {
      const words = String(name || '').trim().split(/\s+/u).filter(Boolean)
      if (!words.length) return '?'
      const first = Array.from(words[0])
      if (words.length === 1) return first.slice(0, /^[\u3400-\u9fff]/u.test(words[0]) ? 1 : 2).join('').toUpperCase()
      return (first[0] + Array.from(words[1])[0]).toUpperCase()
    }

    function accentOf(provider) {
      let hash = 0
      for (const char of String(provider)) hash = (hash * 31 + char.codePointAt(0)) >>> 0
      return FALLBACK_ACCENTS[hash % FALLBACK_ACCENTS.length]
    }

    function rankSubsequence(text, query) {
      let at = 0, first = -1, previous = -1, gaps = 0
      for (let i = 0; i < text.length && at < query.length; i += 1) {
        if (text[i] !== query[at]) continue
        if (first < 0) first = i
        if (previous >= 0) gaps += i - previous - 1
        previous = i
        at += 1
      }
      if (at !== query.length) return null
      return first * 2 + gaps * 2 + (previous - first + 1 - query.length)
    }

    function scoreField(field, token, base) {
      if (!field || !token) return null
      if (field === token) return base
      const length = Math.min(64, Math.max(0, field.length - token.length))
      if (field.startsWith(token)) return base + 2 + length
      const boundary = [' ', '-', '_', '/'].map(c => field.indexOf(c + token)).filter(i => i >= 0)
      if (boundary.length) return base + 4 + Math.min(...boundary) * 2 + length
      const contained = field.indexOf(token)
      if (contained >= 0) return base + 6 + contained * 2 + length
      if (token.length >= 3) {
        const fuzzy = rankSubsequence(field, token)
        return fuzzy === null ? null : base + 20 + fuzzy
      }
      return null
    }

    /**
     * Rank by name, description, model id, provider id, and finally the whole
     * searchable string. Each whitespace-separated token must match.
     * Negative scores are valid (favorites get a bounded boost).
     */
    function scoreModel(row, query) {
      const tokens = normalize(query).split(/\s+/u).filter(Boolean)
      if (!tokens.length) return 0
      const fields = [row.name, row.description, row.id, row.provider, row.providerName]
        .map(normalize).filter(Boolean)
      const all = fields.join(' ')
      let score = 0
      for (const token of tokens) {
        let best = null
        for (let i = 0; i <= fields.length; i += 1) {
          const value = i < fields.length ? fields[i] : all
          const next = scoreField(value, token, i * 10)
          if (next !== null && (best === null || next < best)) best = next
        }
        if (best === null) return null
        score += best
      }
      return row.favorite ? score - FAVORITE_BOOST : score
    }

    /**
     * The all-drag effort model. The displayed draft differs from the committed
     * selection until the pointer is released. There is no submit in setDraft.
     * `auto` is metadata-driven: some routes advertise it among their levels;
     * the slider's manual stops never include it.
     */
    function resolveReasoning(model, selected, showOff, pending) {
      const meta = model?.reasoning
      const all = Array.isArray(meta?.efforts)
        ? meta.efforts.filter(level => level && typeof level.id === 'string' && level.id.length > 0
          && typeof level.name === 'string')
        : []
      const defaultId = meta?.defaultEffort
      const effectiveId = selected ?? defaultId
      const isAuto = level => level.id.toLowerCase() === 'auto' || level.name.trim().toLowerCase() === 'auto'
      const autoOption = all.find(isAuto)
      const committed = all.find(level => level.id === effectiveId)
      const autoMode = autoOption !== undefined && committed?.id === autoOption.id
      const hidesOff = model !== undefined && DEEPSEEK_PROVIDERS.has(model.provider)
        && showOff !== true && defaultId !== 'off' && committed?.id !== 'off'
      let manual = all.filter(level => !isAuto(level) && (!hidesOff || level.id !== 'off'))
      // An Auto-only route gets no writable detent; drag still has a visual track.
      const stops = autoMode && manual.length === 0 ? [autoOption] : manual
      const manualEnabled = manual.length >= 2 && !autoMode && stops.length > 0
      const committedIndex = Math.max(0, stops.findIndex(level => level.id === committed?.id))
      const hasDisplay = all.length > 0
      const label = committed?.name ?? (effectiveId === undefined && hasDisplay ? null : effectiveId)
      return {
        hasDisplay, levels: stops, manual, autoOption, autoMode, manualEnabled,
        committedIndex, effectiveId, label, pending: pending === true, hidesOff,
      }
    }

    /**
     * State transition for a pointer preview. Ignores input outside the
     * track, on a disabled slider, or when the model has no manual stops.
     * The caller is the ONLY place that calls select.
     */
    function draftIndexAt(clientX, rect, ctx, count) {
      if (!ctx.manualEnabled || ctx.pending || ctx.autoMode || count < 1 || !rect || rect.width <= 0) return null
      if (typeof clientX !== 'number' || !Number.isFinite(clientX)) return null
      const inset = 11
      const usable = Math.max(1, rect.width - inset * 2)
      return Math.round(clamp01((clientX - rect.left - inset) / usable) * (count - 1))
    }

    function thumbOffset(pct, width) {
      const size = 24
      const usable = Math.max(0, width - size)
      return Math.max(0, Math.min(usable, clamp01(pct) * usable))
    }

    /** A favorite is keyed by provider and model ID; changing labels won't lose it. */
    function readFavorites() {
      try {
        const raw = window.localStorage.getItem(FAVORITES_KEY)
        if (!raw) return []
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.filter(entry => entry && typeof entry.provider === 'string' && typeof entry.model === 'string') : []
      } catch (error) {
        console.warn('[dsh-t3-effort-picker] favorites could not be read:', error)
        return []
      }
    }

    function createFavoritesStore() {
      let value = readFavorites()
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
        toggle(provider, model) {
          const present = value.some(entry => entry.provider === provider && entry.model === model)
          value = present ? value.filter(entry => entry.provider !== provider || entry.model !== model) : [...value, { provider, model }]
          try { window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(value)) }
          catch (error) { console.warn('[dsh-t3-effort-picker] favorites could not be saved:', error) }
          for (const listener of [...listeners]) listener()
        },
      }
    }

    function isMacPlatform() {
      return typeof navigator !== 'undefined' && /mac|iphone|ipad|ipod/i.test(String(navigator.platform || ''))
    }
    const jumpLabel = index => `${isMacPlatform() ? '⌘' : 'Ctrl+'}${index + 1}`
    const toggleLabel = () => isMacPlatform() ? '⌘⇧M' : 'Ctrl+Shift+M'
    function jumpIndex(event) {
      const primary = isMacPlatform() ? event.metaKey : event.ctrlKey
      if (!primary || event.shiftKey || event.altKey || event.repeat || !/^[1-9]$/u.test(event.key)) return null
      return Number(event.key) - 1
    }
    function isToggleChord(event) {
      const primary = isMacPlatform() ? event.metaKey : event.ctrlKey
      return primary && event.shiftKey && !event.altKey && !event.repeat && (event.code === 'KeyM' || String(event.key).toLowerCase() === 'm')
    }

    // --------------------------------------------------------------- icons

    function svg(children, props = {}) {
      return h('svg', {
        viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false, ...props,
      }, children)
    }
    const SearchIcon = props => svg([h('circle', { cx: 11, cy: 11, r: 7.5, key: 'c' }), h('path', { d: 'm21 21-4.35-4.35', key: 'p' })], props)
    const StarIcon = ({ filled, ...props }) => h('svg', {
      viewBox: '0 0 24 24', width: 16, height: 16, fill: filled ? 'currentColor' : 'none', stroke: 'currentColor',
      strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false, ...props,
    }, h('path', { d: 'm12 3 2.72 5.51 6.08.88-4.4 4.29 1.04 6.06L12 16.88l-5.44 2.86 1.04-6.0606L3.2 9.39l6.08-.88L12 3Z' }))
    // Use an explicit path for the check to avoid any dependence on icon fonts.
    const CheckIcon = props => svg(h('path', { d: 'm5 12.5 4.5 4.5L19 7.5' }), { strokeWidth: 2.2, ...props })
    const CloseIcon = props => svg(h('path', { d: 'm6 6 12 12M18 6 6 18' }), { width: 12, height: 12, strokeWidth: 2, ...props })
    const ChevronDown = props => svg(h('path', { d: 'm6 9 6 6 6-6' }), { width: 14, height: 14, ...props })
    const SparkIcon = props => svg(h('path', { d: 'M12 3.5 13.8 9l5.5 1.8-5.5 1.8L12 18l-1.8-5.4-5.5-1.8L10.2 9 12 3.5Z' }), { width: 13, height: 13, ...props })
    const ArrowIcon = props => svg(h('path', { d: 'M12 19V5M6 11l6-6 6 6' }), { width: 16, height: 16, strokeWidth: 2, ...props })
    const PlusIcon = props => svg(h('path', { d: 'M12 5v14M5 12h14' }), props)

    function Glyph({ id, name, className }) {
      return h('span', { className, style: { '--t3ep-mark': accentOf(id) }, 'aria-hidden': true }, providerInitials(name))
    }

    function useStore(store) {
      return useSyncExternalStore(
        useCallback(listener => store.subscribe(listener), [store]),
        useCallback(() => store.getSnapshot(), [store]),
      )
    }

    /**
     * Ambient provider name in the composer status dock (`conversation.composer.dock`),
     * rendered to match the host's own status pills (e.g. the cache-hit reading):
     * `label-tertiary` color, secondary font size minus 1px, plain text without an icon.
     */
    function ProviderDockLabel({ directory, language, t }) {
      const state = useStore(directory)
      const label = dockProviderLabel(state, language)
      if (label === null) return null
      return h('span', {
        className: 't3ep-dock-provider',
        'data-t3ep-dock-provider': '',
        title: t('dock.provider.title', { provider: label }),
        'aria-label': t('dock.provider.aria', { provider: label }),
      }, h('span', { className: 't3ep-dock-provider-text' }, label))
    }

    // ---------------------------------------------------------- effort slider

    /**
     * Continuous drag drafts and commits only on release. Models with an Auto
     * mode keep their host-owned mode: dragging animates but cannot submit.
     * Pointer cancellation restores the committed position and never commits.
     */
    function EffortSlider({ reasoning, modelKey, busy, onCommit, t }) {
      const [draft, setDraft] = useState(null)
      const [trackWidth, setTrackWidth] = useState(0)
      const trackRef = useRef(null)
      const gestureRef = useRef(null)
      const live = useRef({ reasoning, busy, onCommit, modelKey })
      live.current = { reasoning, busy, onCommit, modelKey }
      const count = reasoning.levels.length
      const disabled = busy || reasoning.pending || !reasoning.hasDisplay
      const writable = reasoning.manualEnabled && !disabled
      const draftIndex = draft !== null && draft.key === modelKey ? draft.index : null
      const shownIndex = draftIndex ?? reasoning.committedIndex
      const isDragging = gestureRef.current !== null && draftIndex !== null

      const cancelDraft = useCallback(() => {
        const gesture = gestureRef.current
        gestureRef.current = null
        setDraft(null)
        if (gesture !== null) {
          try { trackRef.current?.releasePointerCapture?.(gesture.pointerId) } catch { /* capture may already be gone */ }
        }
      }, [])

      useLayoutEffect(() => {
        const node = trackRef.current
        if (node === null) return undefined
        const measure = () => {
          const next = node.getBoundingClientRect().width
          setTrackWidth(previous => previous === next ? previous : next)
        }
        measure()
        if (typeof ResizeObserver !== 'function') return undefined
        const observer = new ResizeObserver(measure)
        observer.observe(node)
        return () => { observer.disconnect() }
      }, [reasoning.hasDisplay, modelKey])

      // Leaving a route or losing write access restores the committed level.
      // This never submits a new value on behalf of an interrupted pointer.
      useLayoutEffect(() => {
        cancelDraft()
        return cancelDraft
      }, [cancelDraft, disabled, modelKey, reasoning.autoMode])

      const moveDraft = clientX => {
        const gesture = gestureRef.current
        const node = trackRef.current
        if (gesture === null || node === null || !Number.isFinite(clientX)) return
        const current = live.current.reasoning
        const next = draftIndexAt(clientX, node.getBoundingClientRect(), current, current.levels.length)
        if (next === null) return
        gesture.last = next
        setDraft(previous => previous !== null && previous.key === gesture.key && previous.index === next ? previous : { key: gesture.key, index: next })
      }

      const finishDrag = (gesture, commit) => {
        if (gesture === null) return
        const index = gesture.last
        cancelDraft()
        // Only pointer release commits. Cancel, lost capture and unmount do not.
        if (commit !== true) return
        const current = live.current
        if (current.busy || current.reasoning.pending || !current.reasoning.manualEnabled || current.reasoning.autoMode) return
        const level = current.reasoning.levels[index]
        if (level !== undefined) current.onCommit(level.id, index)
      }

      // A pointer can leave the track or window before release. While, and
      // only while, one drag is live, listen on the window to settle it once.
      const activePointer = gestureRef.current?.pointerId ?? null
      useEffect(() => {
        if (activePointer === null) return undefined
        const owns = event => gestureRef.current !== null && event.pointerId === gestureRef.current.pointerId
        const onMove = event => { if (owns(event)) { event.preventDefault?.(); moveDraft(event.clientX) } }
        const onUp = event => { if (owns(event)) { moveDraft(event.clientX); finishDrag(gestureRef.current, true) } }
        const onCancel = event => { if (owns(event)) finishDrag(gestureRef.current, false) }
        window.addEventListener('pointermove', onMove, true)
        window.addEventListener('pointerup', onUp, true)
        window.addEventListener('pointercancel', onCancel, true)
        return () => {
          window.removeEventListener('pointermove', onMove, true)
          window.removeEventListener('pointerup', onUp, true)
          window.removeEventListener('pointercancel', onCancel, true)
        }
      }, [activePointer])

      const onPointerDown = event => {
        if (!writable || gestureRef.current !== null || (event.button !== undefined && event.button !== 0)) return
        const node = trackRef.current
        if (node === null) return
        const index = draftIndexAt(event.clientX, node.getBoundingClientRect(), reasoning, count)
        if (index === null) return
        event.preventDefault()
        event.stopPropagation()
        gestureRef.current = { pointerId: event.pointerId, key: modelKey, last: index }
        try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch { /* window listeners still settle it */ }
        setDraft({ key: modelKey, index })
        try { event.currentTarget.focus?.({ preventScroll: true }) } catch { /* focus is optional */ }
      }
      const onLostPointerCapture = event => {
        const gesture = gestureRef.current
        if (gesture !== null && gesture.pointerId === event.pointerId) finishDrag(gesture, false)
      }
      const commitByKey = event => {
        if (!writable) return
        const next = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? Math.min(count - 1, reasoning.committedIndex + 1)
          : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? Math.max(0, reasoning.committedIndex - 1)
            : event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : null
        if (next === null) return
        event.preventDefault()
        event.stopPropagation()
        onCommit(reasoning.levels[next].id, next)
      }

      if (!reasoning.hasDisplay) return null
      const preview = draftIndex !== null && reasoning.levels[draftIndex] !== undefined
        ? (reasoning.autoMode ? reasoning.autoOption.name : reasoning.levels[draftIndex].name)
        : (reasoning.label ?? t('effort.default'))
      const percent = count > 1 ? clamp01(shownIndex / (count - 1)) : (reasoning.autoMode ? 1 : 0)
      const energy = reasoning.autoMode ? 0 : percent < 0.34 ? 0 : percent < 0.58 ? 0.16 : percent < 0.84 ? 0.55 : 1
      const tickColor = percent < 0.34 ? '#9bc4ff' : percent < 0.58 ? '#a9bcff' : percent < 0.84 ? '#c0adff' : '#d4b9ff'
      const thumbPx = thumbOffset(percent, trackWidth || 383)
      const fillPct = trackWidth > 0 ? Math.min(100, ((thumbPx + 14) / trackWidth) * 100) : 0
      const stops = reasoning.levels.map((level, index) => {
        const px = thumbOffset(count > 1 ? index / (count - 1) : 0, trackWidth || 383) + 12
        return { level, index, px, on: index <= shownIndex }
      })
      return h('div', {
        className: 't3ep-effort', 'data-t3ep': 'effort', 'data-disabled': disabled || undefined,
        'data-dragging': isDragging || undefined, style: { '--t3ep-effort-color': tickColor },
      },
        h('div', { className: 't3ep-effort-head' },
          h('span', { className: 't3ep-effort-title' }, h(SparkIcon), h('span', {}, t('effort.title'))),
          h('span', { className: 't3ep-effort-value' },
            h('span', { 'data-t3ep': 'effort-preview', className: 't3ep-effort-preview', title: t('effort.carryHint') }, preview),
            reasoning.autoOption !== undefined ? h('button', {
              type: 'button', className: 't3ep-auto', 'aria-pressed': reasoning.autoMode,
              'aria-label': t('effort.autoHelp'), title: t('effort.autoHelp'), disabled: disabled,
              onClick: event => {
                event.stopPropagation()
                if (reasoning.autoMode) {
                  if (reasoning.manual[0] !== undefined) onCommit(reasoning.manual[0].id, 0)
                } else onCommit(reasoning.autoOption.id, -1)
              },
            }, t('effort.auto')) : null,
          ),
        ),
        h('div', {
          ref: trackRef, className: 't3ep-track', role: 'slider', tabIndex: disabled ? -1 : 0,
          'aria-label': t('effort.aria'), 'aria-orientation': 'horizontal',
          'aria-valuemin': 0, 'aria-valuemax': Math.max(0, count - 1),
          'aria-valuenow': reasoning.autoMode ? undefined : Math.max(0, shownIndex),
          'aria-valuetext': preview, 'aria-disabled': disabled || undefined,
          'aria-description': reasoning.autoMode ? t('effort.autoHelp') : t('effort.sliderHint'),
          title: reasoning.autoMode ? t('effort.autoHelp') : t('effort.sliderHint'),
          'data-t3ep': 'track',
          onPointerDown, onLostPointerCapture, onKeyDown: commitByKey, onClick: event => event.stopPropagation(),
        },
          h('span', { className: 't3ep-track-fill', style: { '--t3ep-fill': `${fillPct}%`, '--t3ep-energy': energy } }),
          energy > 0 ? h('span', { className: 't3ep-sparks', 'aria-hidden': true }, SPARKS.map((s, i) => h('i', { key: i, className: s[4], style: { left: `${s[0]}%`, top: `${s[1]}%`, '--t3ep-drift': `${s[2]}s`, '--t3ep-delay': `${s[3]}s` } }))) : null,
          stops.map(stop => h('span', { key: stop.level.id, 'data-on': stop.on || undefined, className: 't3ep-tick', style: { left: `${stop.px}px` } })),
          h('span', { className: 't3ep-thumb', 'data-t3ep': 'thumb', style: { transform: `translateX(${thumbPx}px)`, '--t3ep-energy': energy } }),
        ),
        h('div', { className: 't3ep-labels', 'aria-hidden': true },
          stops.map(stop => h('span', {
            key: stop.level.id, 'data-on': stop.on || undefined, className: 't3ep-label',
            style: { left: `${stop.px}px`, transform: stop.index === 0 ? 'translateX(-25%)' : stop.index === count - 1 ? 'translateX(-75%)' : 'translateX(-50%)' },
          }, stop.level.name)),
        ),
      )
    }
    const SPARKS = [[16, 9, 4.2, -0.8, 'small'], [27, 21, 5.1, -2.2, ''], [38, 10, 4.1, -3.1, 'small'], [52, 22, 5.4, -1.6, ''], [65, 8, 4.6, -2.9, 'cross'], [78, 21, 3.9, -0.6, 'small'], [88, 10, 5.2, -4.0, 'small']]
    // -------------------------------------------------------------- the view

    function ModelPicker({ locked, available: isAvailable, directory, load, select, favorites, t, language }) {
      const state = useStore(directory)
      const favoriteList = useStore(favorites)
      const [open, setOpen] = useState(false)
      const [pane, setPane] = useState('favorites')
      const [query, setQuery] = useState('')
      const [highlight, setHighlight] = useState(0)
      // Whether the highlight row came from keyboard arrow navigation.
      // Mouse hover is handled purely by CSS :hover so it never sticks.
      const [keyboardNav, setKeyboardNav] = useState(false)
      const [toast, setToast] = useState(null)
      const [pendingChoice, setPendingChoice] = useState(null)
      const [optimisticEffort, setOptimisticEffort] = useState(null)
      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const triggerPointerRef = useRef(false)
      const panelRef = useRef(null)
      const searchRef = useRef(null)
      const railRef = useRef(null)
      const rowRefs = useRef([])
      const toastSeq = useRef(0)
      const lastAction = useRef('load')
      const mounted = useRef(true)
      const requestGen = useRef(0)
      const levelsCache = useRef({ key: null, levels: [] })
      const [panelStyle, setPanelStyle] = useState(null)
      const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640)

      useEffect(() => () => { mounted.current = false; requestGen.current += 1 }, [])
      // On route changes, stale optimistic selections and pending labels must
      // not be applied to the next model. The shared directory stays authoritative.
      const route = state.current === null ? '' : `${state.current.provider}/${state.current.model}`
      useEffect(() => {
        requestGen.current += 1
        setOptimisticEffort(null)
        setPendingChoice(null)
      }, [route])

      const favoriteKeys = useMemo(() => new Set(favoriteList.map(e => keyOf(e.provider, e.model))), [favoriteList])
      const allRows = useMemo(() => {
        const rows = []
        state.groups.forEach((group, groupIndex) => {
          const pname = providerName(group.name, group.id, language)
          group.models.forEach((model, modelIndex) => {
            const key = keyOf(group.id, model.id)
            rows.push({
              key, provider: group.id, providerName: pname, model, groupIndex, modelIndex,
              favorite: favoriteKeys.has(key),
            })
          })
        })
        return rows
      }, [state.groups, favoriteKeys, language])
      const providers = useMemo(() => state.groups.map(group => ({
        id: group.id, name: providerName(group.name, group.id, language), count: group.models.length,
        unavailable: state.status === 'ready' && state.routable === false && state.current?.provider === group.id,
      })), [state.groups, state.routable, state.status, state.current?.provider, language])
      const currentRow = state.current === null ? undefined
        : allRows.find(row => row.provider === state.current.provider && row.model.id === state.current.model)
      const currentModel = currentRow?.model
      const routeKey = currentRow?.key ?? ''
      // Do not discard a known model's levels just because a refresh is briefly empty.
      const stabilized = useMemo(() => {
        const live = currentModel?.reasoning?.efforts
        if (Array.isArray(live) && live.length > 0) {
          levelsCache.current = { key: routeKey, levels: live }
          return currentModel
        }
        if (currentModel?.reasoning && levelsCache.current.key === routeKey && levelsCache.current.levels.length > 0) {
          return { ...currentModel, reasoning: { ...currentModel.reasoning, efforts: levelsCache.current.levels } }
        }
        return currentModel
      }, [currentModel, routeKey])
      const effectiveEffort = state.current === null ? undefined
        : optimisticEffort?.route === route ? optimisticEffort.id : state.current.reasoningEffort ?? stabilized?.reasoning?.defaultEffort
      const reasoning = useMemo(() => resolveReasoning(
        stabilized === undefined ? undefined : { ...stabilized, provider: currentRow.provider },
        effectiveEffort, false, state.status === 'selecting' || optimisticEffort !== null,
      ), [stabilized, effectiveEffort, currentRow?.provider, state.status, optimisticEffort])
      const effortLabel = reasoning.hasDisplay ? (reasoning.label ?? t('effort.default')) : state.retainedEffort
      // Show the tag only from the current route's own reasoning metadata (or
      // its committed selection's effort string). A retainedEffort carried over
      // from a different model must never be stamped onto a non-reasoning model.
      const effortTag = reasoning.hasDisplay
        ? triggerEffortTag(effortLabel)
        : currentRow === undefined ? triggerEffortTag(state.retainedEffort ?? effectiveEffort) : null
      // Resolve the advertised level first so its id determines the color
      // bucket (e.g. "Extra High" -> xhigh), not just its display name.
      const tagEffortLevel = effortTag === null ? undefined
        : reasoning.levels.find(level => level.id === effectiveEffort)
          ?? reasoning.levels.find(level => level.name === effortTag || level.id === effortTag.toLowerCase())
      const tagTone = effortTag === null ? 'default' : effortTone(tagEffortLevel?.id ?? effortTag)
      // Adapters are free to advertise custom level ids ("turbo", "deep", ...).
      // Unknown names are mapped by their order in the model's own level list
      // so every distinct level still receives a distinct hue.
      const positionalTones = ['low', 'medium', 'high', 'xhigh', 'max']
      const tagToneFinal = tagTone !== 'default' ? tagTone
        : tagEffortLevel !== undefined && reasoning.levels.length > 1
          ? positionalTones[Math.min(positionalTones.length - 1, Math.floor(reasoning.levels.indexOf(tagEffortLevel) * positionalTones.length / reasoning.levels.length))]
          : 'default'
      const busy = state.status === 'selecting' || pendingChoice !== null
      const waiting = state.current === null && (state.status === 'idle' || state.status === 'loading')

      const q = normalize(query)
      const searching = q.length > 0
      const listed = useMemo(() => {
        if (searching) {
          const scored = []
          for (const row of allRows) {
            const score = scoreModel({
              ...row.model, provider: row.provider, providerName: row.providerName, favorite: row.favorite,
            }, query)
            if (score !== null) scored.push({ row, score })
          }
          scored.sort((a, b) => a.score - b.score
            || Number(b.row.favorite) - Number(a.row.favorite)
            || a.row.groupIndex - b.row.groupIndex || a.row.modelIndex - b.row.modelIndex
            || a.row.model.name.localeCompare(b.row.model.name))
          const byProvider = new Map()
          const sections = []
          for (const { row } of scored) {
            if (!byProvider.has(row.provider)) {
              const section = { id: row.provider, name: row.providerName, rows: [] }
              byProvider.set(row.provider, section)
              sections.push(section)
            }
            byProvider.get(row.provider).rows.push(row)
          }
          return { grouped: true, sections, rows: scored.map(item => item.row) }
        }
        if (pane === 'favorites') {
          const rows = allRows.filter(row => row.favorite)
          return {
            grouped: true,
            sections: providers.map(p => ({ id: p.id, name: p.name, rows: rows.filter(row => row.provider === p.id) })).filter(s => s.rows.length > 0),
            rows,
          }
        }
        const rows = allRows.filter(row => row.provider === pane)
          .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.modelIndex - b.modelIndex)
        return { grouped: false, sections: [], rows }
      }, [allRows, providers, pane, query, searching])

      const jumpLabels = useMemo(() => new Map(listed.rows.slice(0, JUMP_COUNT).map((row, i) => [row.key, jumpLabel(i)])), [listed.rows])
      const modelLabel = waiting ? t('trigger.loading')
        : currentModel?.name ?? (state.current === null ? t('trigger.fallback') : `${state.current.provider}/${state.current.model}`)
      const triggerText = effortTag === null ? modelLabel : `${modelLabel} · ${effortTag}`
      const triggerAria = waiting ? t('trigger.loading')
        : currentModel === undefined ? t('trigger.aria', { model: modelLabel })
          : effortLabel === undefined ? t('trigger.aria', { model: modelLabel })
            : t('trigger.ariaEffort', { model: modelLabel, effort: effortLabel })

      const announceToast = useCallback(text => {
        toastSeq.current += 1
        setToast({ seq: toastSeq.current, text })
      }, [])
      const showToast = useCallback(text => {
        announceToast(text)
      }, [announceToast])

      const reload = useCallback(() => { lastAction.current = 'load'; load() }, [load])
      const close = useCallback((restoreFocus = false) => {
        requestGen.current += 1
        setOpen(false)
        setPane('favorites')
        setQuery('')
        setHighlight(0)
        setKeyboardNav(false)
        setPendingChoice(null)
        setOptimisticEffort(null)
        if (restoreFocus) queueMicrotask(() => { triggerRef.current?.focus() })
      }, [])

      const focusSearchOnOpen = useRef(false)
      const show = useCallback((byKeyboard = false) => {
        focusSearchOnOpen.current = byKeyboard === true
        setOpen(true)
        setPane(favoriteList.length > 0 ? 'favorites' : state.current?.provider ?? 'favorites')
        setQuery('')
        setHighlight(-1)
        setKeyboardNav(false)
        setPendingChoice(null)
        reload()
      }, [favoriteList.length, reload, state.current?.provider])
      const toggle = useCallback((byKeyboard = false) => {
        if (open) close(true)
        else show(byKeyboard)
      }, [close, open, show])

      const failureText = useCallback(error => error.code === 'session/writer-held'
        ? t('error.sessionInUse') : t('error.action', { message: `${error.code}: ${error.message}` }), [t])

      /** Submit one complete selection; clear optimistic state only if still current. */
      const submit = useCallback((selection, optimisticId, afterSuccess) => {
        lastAction.current = 'select'
        const mine = ++requestGen.current
        const isEffort = optimisticId !== undefined
        setPendingChoice(selection)
        setOptimisticEffort(isEffort ? { route: `${selection.provider}/${selection.model}`, id: optimisticId } : null)
        let result
        try { result = select(selection) } catch (error) { result = Promise.reject(error) }
        if (result === undefined) {
          if (requestGen.current === mine) { setPendingChoice(null); setOptimisticEffort(null) }
          return
        }
        Promise.resolve(result).then(outcome => {
          if (!mounted.current) return
          // A newer click supersedes older result UI, including failures. The
          // directory itself still serializes submissions and owns real state.
          if (requestGen.current !== mine) return
          setPendingChoice(null)
          setOptimisticEffort(null)
          if (outcome === undefined) return
          if (!outcome.ok) { announceToast(failureText(outcome.error)); return }
          // The model click settles in place so the effort slider is immediately
          // reachable; choosing the already visible model and dismissing stay
          // separate gestures. Rejected changes keep the panel open for retry.
          if (afterSuccess !== undefined) afterSuccess()
        }, error => {
          if (!mounted.current || requestGen.current !== mine) return
          setPendingChoice(null)
          setOptimisticEffort(null)
          announceToast(t('error.action', { message: error instanceof Error ? error.message : String(error) }))
        })
      }, [announceToast, failureText, select, t])

      // Clicking the checked row dismisses the picker; it does not re-submit.
      // A different model is submitted with its adapter default effort. If it
      // is already the directory's current model, keep the real route/effort.
      const chooseModel = useCallback(row => {
        if (busy || row === undefined) return
        if (currentRow?.key === row.key) { close(false); return }
        // An explicit effort chosen in this composer session follows a model
        // change when the new route advertises a level with the same id/name.
        // Fall back to the new model's adapter default only when it does not.
        const previous = state.current?.reasoningEffort
        const offered = row.model.reasoning?.efforts ?? []
        const carry = previous === undefined || previous.toLowerCase() === 'auto' ? undefined
          : offered.find(level => level.id === previous)
            ?? offered.find(level => level.name.replace(/\s+/gu, '').toLowerCase() === previous.replace(/\s+/gu, '').toLowerCase())
        const effort = carry?.id ?? row.model.reasoning?.defaultEffort
        submit({
          provider: row.provider, model: row.model.id,
          ...effort === undefined ? {} : { reasoningEffort: effort },
        })
      }, [busy, close, currentRow?.key, state.current?.reasoningEffort, submit])

      const chooseEffort = useCallback((effort, index) => {
        const current = directory.getSnapshot()
        if (current.current === null || busy || effort === undefined || effort === null) return
        const row = current.groups.flatMap(group => group.models.map(m => ({ ...m, provider: group.id }))).find(m => m.provider === current.current.provider && m.id === current.current.model)
        if (row === undefined) return
        const now = resolveReasoning(row, current.current.reasoningEffort ?? row.reasoning?.defaultEffort, false, false)
        if (!now.manualEnabled && !now.autoMode) return
        // Auto changes are explicit. Manual detents are only the advertised ones.
        const valid = effort === now.autoOption?.id || (!now.autoMode && now.manual.some(level => level.id === effort))
        if (!valid) return
        if (now.effectiveId === effort) return
        submit({ provider: current.current.provider, model: current.current.model, reasoningEffort: effort }, effort)
      }, [busy, directory, submit])

      // Only the displayed socket may commit. Minimised/detached composer roots
      // cannot write while mounted; active state resumes from the real store.
      const uiRef = useRef({ toggle })
      uiRef.current.toggle = toggle
      useEffect(() => {
        if (!isAvailable) return undefined
        const handle = { enabled: () => !locked && rootRef.current?.isConnected === true && rootRef.current?.getClientRects().length > 0, toggle: () => uiRef.current.toggle(true) }
        mountedPickers.add(handle)
        return () => { mountedPickers.delete(handle) }
      }, [isAvailable, locked])

      // ----------------------------------------------------------------- keys
      // Jump directly to first nine rows of the displayed list; never while
      // the slider or a text field consumes digits. Disabled rows aren't taken.
      useEffect(() => {
        if (!open) return undefined
        const onJump = event => {
          const index = jumpIndex(event)
          if (index === null || busy) return
          if (event.target instanceof Element && event.target.closest('[role="slider"]') !== null) return
          const row = listed.rows[index]
          if (row === undefined) return
          event.preventDefault()
          event.stopImmediatePropagation()
          chooseModel(row)
        }
        window.addEventListener('keydown', onJump, true)
        return () => { window.removeEventListener('keydown', onJump, true) }
      }, [busy, chooseModel, listed.rows, open])

      useEffect(() => {
        if (!open) return undefined
        const outside = event => {
          if (rootRef.current?.contains(event.target) || panelRef.current?.contains(event.target)) return
          close(false)
        }
        document.addEventListener('pointerdown', outside)
        return () => { document.removeEventListener('pointerdown', outside) }
      }, [close, open])

      useEffect(() => {
        if (!open) return undefined
        const onResize = () => setNarrow(window.innerWidth < 640)
        window.addEventListener('resize', onResize)
        return () => { window.removeEventListener('resize', onResize) }
      }, [open])

      // Panel stays in viewport on resize/scroll. Mobile uses a bottom sheet;
      // desktop prefers above-right with an 8px gap, falling back below if
      // there isn't space.
      useLayoutEffect(() => {
        if (!open) return undefined
        const place = () => {
          const rect = triggerRef.current?.getBoundingClientRect()
          if (rect === undefined) return
          const narrow = window.innerWidth < 640
          if (narrow !== mobile) { setMobile(narrow); return }
          if (narrow) {
            const width = Math.min(PANEL_WIDTH, window.innerWidth - 16)
            setPanelStyle({ left: Math.max(8, (window.innerWidth - width) / 2), bottom: 8, width, maxHeight: Math.max(240, Math.min(650, window.innerHeight - 16)) })
            return
          }
          const width = Math.min(PANEL_WIDTH, window.innerWidth - PANEL_MARGIN * 2)
          const availableHeight = window.innerHeight - PANEL_MARGIN * 2
          const height = Math.min(PANEL_HEIGHT, availableHeight)
          const left = Math.min(Math.max(rect.right - width, PANEL_MARGIN), window.innerWidth - width - PANEL_MARGIN)
          const above = rect.top - 8 - height
          const below = rect.bottom + 8
          const top = above >= PANEL_MARGIN ? above : below + height <= window.innerHeight - PANEL_MARGIN ? below : Math.max(PANEL_MARGIN, Math.min(above, window.innerHeight - height - PANEL_MARGIN))
          setPanelStyle({ left, top, width, height })
        }
        place()
        window.addEventListener('resize', place)
        window.addEventListener('scroll', place, true)
        return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
      }, [open, mobile, state.groups, reasoning.hasDisplay])

      useLayoutEffect(() => {
        if (!open) return
        if (focusSearchOnOpen.current) {
          focusSearchOnOpen.current = false
          searchRef.current?.focus({ preventScroll: true })
        }
      }, [open])

      useEffect(() => {
        if (!open || highlight >= 0) return
        const found = listed.rows.findIndex(row => row.key === routeKey)
        setHighlight(found >= 0 ? found : 0)
      }, [open, highlight, listed.rows, routeKey])
      useEffect(() => { if (!open) setHighlight(-1) }, [open])
      useEffect(() => {
        if (!open || highlight < 0) return
        rowRefs.current[highlight]?.scrollIntoView?.({ block: 'nearest' })
      }, [open, highlight])

      const closePanelBlur = event => {
        if (event.relatedTarget instanceof Node && (rootRef.current?.contains(event.relatedTarget) || panelRef.current?.contains(event.relatedTarget))) return
        // Window blur yields a null relatedTarget. A pointer drag can itself
        // focus the slider outside React's subtree, so do not treat that blur
        // as an outside click. Real outside presses go through `outside`.
        if (event.relatedTarget === null) return
        close(false)
      }

      const railSelect = id => {
        setPane(id)
        setQuery('')
        setHighlight(-1)
        setKeyboardNav(false)
        setPendingChoice(null)
        setOptimisticEffort(null)
      }

      const clearQuery = () => { setQuery(''); setHighlight(-1); setKeyboardNav(false); queueMicrotask(() => searchRef.current?.focus({ preventScroll: true })) }
      const onRailKeyDown = event => {
        if (event.key === 'ArrowRight' && event.target instanceof HTMLButtonElement && event.target.dataset.t3epRail !== undefined) {
          event.preventDefault(); searchRef.current?.focus({ preventScroll: true })
        }
      }
      const onSearchKeyDown = event => {
        if (event.nativeEvent?.isComposing || event.isComposing) return
        if (event.key === 'ArrowRight' && query.length === 0 && event.target.selectionStart === event.target.value.length) {
          event.preventDefault(); railRef.current?.querySelector('button')?.focus()
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          if (listed.rows.length === 0) return
          event.preventDefault()
          const delta = event.key === 'ArrowDown' ? 1 : -1
          setKeyboardNav(true)
          setHighlight(prev => mod(prev + delta, listed.rows.length))
        } else if (event.key === 'Enter') {
          const target = listed.rows[highlight] ?? listed.rows.find(item => item.key === routeKey) ?? listed.rows[0]
          if (target !== undefined) { event.preventDefault(); chooseModel(target) }
        }
      }
      const onPanelKeyDown = event => {
        if (event.isComposing || event.nativeEvent?.isComposing) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          const target = event.target
          if (target instanceof Element && target.closest('[role="slider"]') !== null) { triggerRef.current?.focus(); return }
          close(true)
        }
      }

      if (!isAvailable) return null

      const renderModelRow = (row, index) => {
        const selected = currentRow?.key === row.key
        const favorite = favoriteKeys.has(row.key)
        const label = jumpLabels.get(row.key)
        const isKeyTarget = keyboardNav && highlight >= 0 && row.key === listed.rows[highlight]?.key
        return h('div', {
          key: row.key, className: 't3ep-row' + (selected ? ' t3ep-selected' : '') + (isKeyTarget ? ' t3ep-active' : ''),
          'data-t3ep-row': '', 'data-t3ep-active': isKeyTarget || undefined,
        },
          h('button', {
            type: 'button', role: 'option', 'aria-selected': selected, id: `t3ep-model-option-${index}`,
            ref: node => { rowRefs.current[index] = node },
            className: 't3ep-model', tabIndex: -1, disabled: busy,
            'data-t3ep-model': row.key, title: row.model.description || row.model.name,
            onMouseDown: event => { event.preventDefault() },
            onClick: () => { chooseModel(row) },
          },
            h('span', { className: 't3ep-model-copy' },
              h('span', { className: 't3ep-model-name' }, row.model.name),
              h('span', { className: 't3ep-model-meta' },
                !listed.grouped ? h('span', { className: 't3ep-meta-note' }, row.model.description || row.model.id)
                  : h(React.Fragment, null,
                    h(Glyph, { id: row.provider, name: row.providerName, className: 't3ep-glyph t3ep-row-glyph' }),
                    h('span', { className: 't3ep-meta-text' }, row.model.description || row.providerName),
                  ),
              ),
            ),
            h('span', { className: 't3ep-row-end' },
              selected ? h(CheckIcon, { className: 't3ep-check' }) : null,
              label === undefined ? null : h('kbd', { className: 't3ep-kbd', title: t('shortcut.aria', { label }) }, label),
            ),
          ),
          // A sibling avoids nesting an interactive star inside the option.
          h('button', {
            type: 'button', className: 't3ep-star' + (favorite ? ' t3ep-starred' : ''), tabIndex: 0,
            'aria-label': t('favorite.saveGroupMark', { model: row.model.name }),
            'aria-pressed': favorite, title: favorite ? t('favorite.remove', { model: row.model.name }) : t('favorite.add', { model: row.model.name }),
            'data-t3ep-star': row.key, disabled: busy,
            onClick: event => { event.stopPropagation(); favorites.toggle(row.provider, row.model.id) },
          }, h(StarIcon, { filled: favorite })),
        )
      }

      const statusNodes = []
      if (waiting) statusNodes.push(h('div', { key: 'loading', className: 't3ep-status' }, t('status.loading')))
      if (state.error !== null && lastAction.current === 'load') {
        statusNodes.push(h('div', { key: 'load-error', className: 't3ep-alert', role: 'alert' }, h('span', {}, t('error.load', { message: state.error })), h('button', { type: 'button', className: 't3ep-retry', onClick: reload }, t('action.retry'))))
      }
      for (const failure of state.failures) {
        statusNodes.push(h('div', { key: `failure:${failure.id}`, className: 't3ep-alert t3ep-warn', role: 'status' },
          h('span', {}, t('warning.groupLoad', { name: providerName(failure.name, failure.id, language), message: failure.message })), h('button', { type: 'button', className: 't3ep-retry', onClick: reload }, t('action.retry'))))
      }

      let resultNodes
      if (listed.rows.length === 0) {
        const isEmptyCatalog = state.status === 'ready' && state.groups.length === 0
        const isFav = !searching && pane === 'favorites' && !isEmptyCatalog
        resultNodes = h('div', { className: 't3ep-empty', role: 'status' },
          h('span', { className: 't3ep-empty-mark' }, h(StarIcon, { filled: isFav })),
          h('span', { className: 't3ep-empty-title' }, isEmptyCatalog ? t('empty.noModels') : searching ? t('empty.models') : isFav ? t('empty.favorites') : t('empty.noModels')),
          state.status !== 'loading' ? h('p', { className: 't3ep-empty-hint' }, isEmptyCatalog ? t('empty.noModelsHint') : isFav ? t('empty.favoritesHint') : t('empty.queryHint')) : null,
          searching || (isEmptyCatalog && state.error === null) ? h('button', { type: 'button', className: 't3ep-empty-action', onClick: clearQuery }, t('empty.clear')) : null,
        )
      } else if (listed.grouped) {
        resultNodes = listed.sections.map(section => h('div', { className: 't3ep-section', key: section.id },
          h('div', { className: 't3ep-section-head' },
            h(Glyph, { id: section.id, name: section.name, className: 't3ep-glyph t3ep-section-glyph' }),
            h('span', { className: 't3ep-section-name' }, section.name),
            h('span', { className: 't3ep-section-count' }, t('group.models', { count: section.rows.length })),
          ),
          section.rows.map(row => renderModelRow(row, listed.rows.indexOf(row))),
        ))
      } else {
        resultNodes = listed.rows.map((row, index) => renderModelRow(row, index))
      }

      const rail = searching ? null : h('aside', {
        ref: railRef, className: 't3ep-rail', role: 'toolbar', 'aria-label': t('rail.aria'), 'aria-orientation': 'vertical',
        onKeyDown: onRailKeyDown,
      },
        h('div', { className: 't3ep-rail-title', 'aria-hidden': true }, t('rail.title')),
        h('div', { className: 't3ep-rail-list' },
          h('button', {
            type: 'button', 'data-t3ep-rail': 'favorites', 'aria-pressed': pane === 'favorites', 'aria-current': pane === 'favorites' || undefined,
            className: 't3ep-rail-item t3ep-rail-favorites', 'aria-label': t('rail.favorites'),
            title: t('rail.favorites'), onMouseDown: event => { event.preventDefault() }, onClick: () => { railSelect('favorites') },
          }, h(StarIcon, { filled: true, className: 't3ep-rail-star' }), h('span', { className: 't3ep-rail-name' }, t('rail.favorites'))),
          h('span', { className: 't3ep-rail-divider', role: 'separator', 'aria-hidden': true }),
          providers.map(provider => h('button', {
            key: provider.id, type: 'button', 'data-t3ep-rail': provider.id, 'aria-pressed': pane === provider.id, 'aria-current': pane === provider.id || undefined,
            'aria-label': provider.name,
            title: provider.unavailable ? `${provider.name} — ${t('trigger.unavailable')}` : provider.name,
            className: 't3ep-rail-item', onMouseDown: event => { event.preventDefault() }, onClick: () => { railSelect(provider.id) },
          },
            h('span', { className: 't3ep-rail-name' }, provider.name),
          )),
        ),
      )

      const panel = h('div', {
        ref: panelRef, className: 't3ep-panel' + (mobile ? ' t3ep-panel-mobile' : ''), style: panelStyle ?? { visibility: 'hidden', left: 0, top: 0, width: PANEL_WIDTH, height: PANEL_HEIGHT },
        role: 'dialog', 'aria-label': t('panel.aria'), 'aria-modal': false,
        'data-t3ep-dialog': '', onBlur: closePanelBlur, onKeyDown: onPanelKeyDown,
      },
        rail,
        h('section', { className: 't3ep-main', 'aria-label': t('panel.aria') },
          h('div', { className: 't3ep-search' },
            h(SearchIcon, { className: 't3ep-search-icon' }),
            h('input', {
              ref: searchRef, type: 'text', className: 't3ep-search-input', value: query, onChange: event => { setQuery(event.target.value); setHighlight(-1); setKeyboardNav(false) },
              placeholder: t('search.placeholder'), 'aria-label': t('search.aria'), role: 'combobox',
              'aria-autocomplete': 'list', 'aria-controls': 't3ep-model-results', 'aria-activedescendant': listed.rows.length > 0 && highlight >= 0 && listed.rows[highlight] !== undefined ? `t3ep-model-option-${highlight}` : undefined,
              'aria-expanded': listed.rows.length > 0, autoComplete: 'off', autoCorrect: 'off', spellCheck: false,
              onKeyDown: onSearchKeyDown,
            }),
            query.length === 0 ? h('span', { className: 't3ep-search-hint', 'aria-hidden': true }, t('search.hint')) : h('button', { type: 'button', className: 't3ep-search-clear', 'aria-label': t('search.clear'), title: t('search.clear'), onMouseDown: event => { event.preventDefault() }, onClick: clearQuery }, h(CloseIcon)),
          ),
          statusNodes,
          h('div', {
            role: 'listbox', 'aria-label': t('panel.aria'), id: 't3ep-model-results', className: 't3ep-list',
            onPointerMove: () => { if (keyboardNav) setKeyboardNav(false) },
          },
            h('div', { role: 'presentation', className: 't3ep-results' }, resultNodes),
          ),
          h(EffortSlider, { reasoning, modelKey: routeKey, busy, onCommit: chooseEffort, t }),
        ),
      )

      return h('div', { className: 't3ep-root', ref: rootRef, onBlur: closePanelBlur },
        h('button', {
          ref: triggerRef, type: 'button', className: 't3ep-trigger', 'data-t3ep-trigger': '',
          'aria-label': triggerAria, 'aria-haspopup': 'dialog', 'aria-expanded': open,
          title: `${triggerText} · ${toggleLabel()}`, 'aria-keyshortcuts': isMacPlatform() ? 'Meta+Shift+M' : 'Control+Shift+M', disabled: locked,
          onPointerDown: () => { triggerPointerRef.current = true },
          onClick: () => { const byKeyboard = !triggerPointerRef.current; triggerPointerRef.current = false; toggle(byKeyboard) },
        },
          h('span', { className: 't3ep-trigger-label' }, modelLabel),
          effortTag !== null
            ? h('span', {
              className: `t3ep-trigger-effort t3ep-tone-${tagToneFinal}`,
              'data-t3ep-effort-tag': '',
              'data-t3ep-tone': tagToneFinal,
              title: t('trigger.effortTag', { effort: effortTag, model: modelLabel }),
              'aria-hidden': true,
            }, h('span', { className: 't3ep-trigger-effort-text' }, effortTag))
            : null,
          busy ? h('span', { className: 't3ep-spinner', role: 'progressbar', 'aria-label': t('trigger.loading') }) : null,
          h(ChevronDown, { className: 't3ep-chevron' + (open ? ' t3ep-chevron-open' : '') }),
        ),
        open ? ReactDOM.createPortal(panel, document.body) : null,
        toast === null ? null : h('div', { key: toast.seq, className: 't3ep-toast', role: 'alert' }, toast.text),
      )
    }

    // A document-wide toggle works even while the composer holds focus.
    const mountedPickers = new Set()
    function toggleTarget() {
      let target = null
      for (const picker of mountedPickers) if (picker.enabled()) target = picker
      return target
    }
    function onToggleKeyDown(event) {
      if (!isToggleChord(event)) return
      const target = toggleTarget()
      if (target === null) return
      event.preventDefault()
      event.stopImmediatePropagation()
      target.toggle()
    }

    // --------------------------------------------------------------- styles
    const CSS = `
.t3ep-dock-provider { order: 1; display: inline-flex; align-items: center; max-width: 180px; padding: 1px 8px; border-radius: var(--dsw-radius-sm, 4px); color: var(--dsw-alias-label-tertiary, #8e95a3); font: inherit; font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px); line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px)); font-variant-numeric: tabular-nums; white-space: nowrap; cursor: default; user-select: none; -webkit-user-select: none; transition: color .12s ease, background-color .12s ease; }
.t3ep-dock-provider:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,140,.12)); color: var(--dsw-alias-label-secondary, #b9c1ce); }
.t3ep-dock-provider-text { overflow: hidden; text-overflow: ellipsis; min-width: 0; white-space: nowrap; }
.t3ep-root { position: relative; min-width: 0; }
.t3ep-trigger { --t3ep-focus-ring: var(--dsw-alias-state-business-primary, #7da8ff); display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: min(460px, 60cqw); height: 28px; padding: 0 5px 0 9px; border: 0; border-radius: 24px; outline: none; background: transparent; color: var(--dsw-alias-label-secondary, #4b5563); font: 500 13px/20px var(--dsw-font-family, inherit); cursor: pointer; }
.t3ep-trigger:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(128,128,140,.16)); }
.t3ep-trigger:focus-visible { box-shadow: 0 0 0 2px color-mix(in srgb, var(--t3ep-focus-ring) 70%, transparent); }
.t3ep-trigger:disabled { color: var(--dsw-alias-label-dimmed, #667080); cursor: default; }
.t3ep-trigger-label { flex: 0 1000 auto; min-width: 0; display: var(--dsh-composer-model-text-display, block); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.t3ep-trigger-effort { --t3ep-tone-a: 99, 102, 241; --t3ep-tone-b: 59, 130, 246; --t3ep-tone-text: #3730a3; position: relative; isolation: isolate; flex: 0 20 auto; display: var(--dsh-composer-model-text-display, inline-flex); align-items: center; gap: 4px; min-width: 0; height: 20px; max-width: 104px; padding: 0 8px 0 6px; border: 0; border-radius: 999px; background: radial-gradient(110% 190% at 6% 0%, rgba(var(--t3ep-tone-a), .42) 0%, rgba(var(--t3ep-tone-a), 0) 66%), radial-gradient(125% 190% at 96% 100%, rgba(var(--t3ep-tone-b), .36) 0%, rgba(var(--t3ep-tone-b), 0) 72%), linear-gradient(180deg, rgba(255,255,255,.62) 0%, rgba(250,251,255,.20) 48%, rgba(255,255,255,.40) 100%); color: var(--t3ep-tone-text); box-shadow: inset 0 1px 0 rgba(255,255,255,.98), inset 0 -1px 0 rgba(255,255,255,.82), inset 1px 0 0 rgba(255,255,255,.5), 0 0 0 .5px rgba(var(--t3ep-tone-a), .36), 0 3px 10px -3px rgba(var(--t3ep-tone-a), .34), 0 1px 2px rgba(var(--t3ep-tone-b), .12); -webkit-backdrop-filter: blur(12px) saturate(180%); backdrop-filter: blur(12px) saturate(180%); font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: .015em; white-space: nowrap; transition: box-shadow .14s ease, filter .14s ease; }
.t3ep-trigger-effort::before { content: ''; flex: 0 0 auto; width: 4px; height: 4px; border-radius: 50%; background: var(--t3ep-tone-text); box-shadow: 0 0 0 1.5px rgba(var(--t3ep-tone-a), .22), 0 0 5px rgba(var(--t3ep-tone-a), .75); opacity: .9; }
.t3ep-trigger-effort::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: linear-gradient(120deg, rgba(255,255,255,.46) 0%, rgba(255,255,255,0) 42%, rgba(255,255,255,0) 68%, rgba(255,255,255,.22) 100%); pointer-events: none; z-index: -1; }
.t3ep-trigger-effort-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.t3ep-trigger:hover:not(:disabled) .t3ep-trigger-effort { box-shadow: inset 0 1px 0 rgba(255,255,255,1), inset 0 -1px 0 rgba(255,255,255,.82), inset 1px 0 0 rgba(255,255,255,.55), 0 0 0 .5px rgba(var(--t3ep-tone-a), .56), 0 3px 12px -2px rgba(var(--t3ep-tone-a), .46), 0 1px 3px rgba(var(--t3ep-tone-b), .14); filter: saturate(1.1); }
.t3ep-trigger:disabled .t3ep-trigger-effort { opacity: .58; filter: saturate(.72); }
/* Tonal glass system: one hue per reasoning level, cool -> hot as effort climbs. */
.t3ep-tone-off { --t3ep-tone-a: 148, 163, 184; --t3ep-tone-b: 100, 116, 139; --t3ep-tone-text: #475569; }
.t3ep-tone-low { --t3ep-tone-a: 45, 212, 191; --t3ep-tone-b: 34, 211, 238; --t3ep-tone-text: #0b6e66; }
.t3ep-tone-medium { --t3ep-tone-a: 56, 189, 248; --t3ep-tone-b: 59, 130, 246; --t3ep-tone-text: #1d4ed8; }
.t3ep-tone-high { --t3ep-tone-a: 139, 92, 246; --t3ep-tone-b: 99, 102, 241; --t3ep-tone-text: #4c1d95; }
.t3ep-tone-xhigh { --t3ep-tone-a: 217, 70, 239; --t3ep-tone-b: 236, 72, 153; --t3ep-tone-text: #9d174d; }
.t3ep-tone-max { --t3ep-tone-a: 245, 158, 11; --t3ep-tone-b: 251, 113, 133; --t3ep-tone-text: #9a4a06; }
.t3ep-tone-auto { --t3ep-tone-a: 6, 182, 212; --t3ep-tone-b: 139, 92, 246; --t3ep-tone-text: #0e5f86; }
.t3ep-tone-default { --t3ep-tone-a: 99, 102, 241; --t3ep-tone-b: 59, 130, 246; --t3ep-tone-text: #3730a3; }
body[data-ds-dark-theme] .t3ep-trigger-effort { background: radial-gradient(110% 190% at 6% 0%, rgba(var(--t3ep-tone-a), .34) 0%, rgba(var(--t3ep-tone-a), 0) 68%), radial-gradient(125% 190% at 96% 100%, rgba(var(--t3ep-tone-b), .30) 0%, rgba(var(--t3ep-tone-b), 0) 74%), linear-gradient(180deg, rgba(255,255,255,.15) 0%, rgba(255,255,255,.04) 100%); color: var(--t3ep-tone-text-dark, var(--t3ep-tone-text)); box-shadow: inset 0 1px 0 rgba(255,255,255,.32), inset 0 -1px 0 rgba(255,255,255,.10), inset 1px 0 0 rgba(255,255,255,.12), 0 0 0 .5px rgba(var(--t3ep-tone-a), .46), 0 2px 10px rgba(0,0,0,.36), 0 0 14px -4px rgba(var(--t3ep-tone-a), .44); }
body[data-ds-dark-theme] .t3ep-trigger-effort::before { background: var(--t3ep-tone-text-dark, var(--t3ep-tone-text)); box-shadow: 0 0 0 1.5px rgba(var(--t3ep-tone-a), .26), 0 0 6px rgba(var(--t3ep-tone-a), .9); opacity: 1; }
body[data-ds-dark-theme] .t3ep-trigger-effort::after { background: linear-gradient(120deg, rgba(255,255,255,.22) 0%, rgba(255,255,255,0) 44%, rgba(255,255,255,0) 70%, rgba(255,255,255,.10) 100%); }
body[data-ds-dark-theme] .t3ep-trigger:hover:not(:disabled) .t3ep-trigger-effort { box-shadow: inset 0 1px 0 rgba(255,255,255,.42), inset 0 -1px 0 rgba(255,255,255,.14), inset 1px 0 0 rgba(255,255,255,.16), 0 0 0 .5px rgba(var(--t3ep-tone-a), .66), 0 3px 14px rgba(0,0,0,.42), 0 0 18px -4px rgba(var(--t3ep-tone-a), .58); }
body[data-ds-dark-theme] .t3ep-tone-off { --t3ep-tone-a: 148, 163, 184; --t3ep-tone-b: 100, 116, 139; --t3ep-tone-text-dark: #cbd5e1; }
body[data-ds-dark-theme] .t3ep-tone-low { --t3ep-tone-a: 45, 212, 191; --t3ep-tone-b: 34, 211, 238; --t3ep-tone-text-dark: #99f6e4; }
body[data-ds-dark-theme] .t3ep-tone-medium { --t3ep-tone-a: 56, 189, 248; --t3ep-tone-b: 59, 130, 246; --t3ep-tone-text-dark: #bae6fd; }
body[data-ds-dark-theme] .t3ep-tone-high { --t3ep-tone-a: 139, 92, 246; --t3ep-tone-b: 99, 102, 241; --t3ep-tone-text-dark: #ddd6fe; }
body[data-ds-dark-theme] .t3ep-tone-xhigh { --t3ep-tone-a: 217, 70, 239; --t3ep-tone-b: 236, 72, 153; --t3ep-tone-text-dark: #f5d0fe; }
body[data-ds-dark-theme] .t3ep-tone-max { --t3ep-tone-a: 245, 158, 11; --t3ep-tone-b: 251, 113, 133; --t3ep-tone-text-dark: #fde68a; }
body[data-ds-dark-theme] .t3ep-tone-auto { --t3ep-tone-a: 6, 182, 212; --t3ep-tone-b: 139, 92, 246; --t3ep-tone-text-dark: #a5f3fc; }
body[data-ds-dark-theme] .t3ep-tone-default { --t3ep-tone-a: 99, 102, 241; --t3ep-tone-b: 59, 130, 246; --t3ep-tone-text-dark: #c7d2fe; }
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) { .t3ep-trigger-effort { background: linear-gradient(135deg, rgba(var(--t3ep-tone-a), .26), rgba(var(--t3ep-tone-b), .20)), linear-gradient(180deg, #ffffff, #f5f7ff); } body[data-ds-dark-theme] .t3ep-trigger-effort { background: linear-gradient(135deg, rgba(var(--t3ep-tone-a), .26), rgba(var(--t3ep-tone-b), .20)), linear-gradient(180deg, #242733, #1b1e2c); } }
@media (prefers-reduced-transparency: reduce) { .t3ep-trigger-effort { -webkit-backdrop-filter: none; backdrop-filter: none; } }
.t3ep-panel { --t3ep-focus-ring: var(--dsw-alias-state-business-primary, #7da8ff); position: fixed; z-index: 1100; display: flex; min-width: 0; overflow: hidden; padding: 0; border: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.09)); border-radius: 16px; background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-2, #262930)); background: color-mix(in srgb, var(--dsw-alias-bg-layer-2, #262930) 96%, var(--dsw-alias-bg-base, #17191d)); box-shadow: var(--dsw-elevation-prominent, 0 24px 60px rgba(0,0,0,.4)); color: var(--dsw-alias-label-primary, #eceef5); font-family: var(--dsw-font-family, inherit); font-size: 12px; opacity: 1; isolation: isolate; }
.t3ep-panel * { box-sizing: border-box; }
.t3ep-panel button, .t3ep-panel input { font-family: inherit; }
.t3ep-panel :focus-visible { outline: 2px solid var(--t3ep-focus-ring, #7da8ff); outline-offset: -2px; }
.t3ep-rail { flex: 0 0 180px; min-width: 0; display: flex; flex-direction: column; overflow: hidden; padding: 12px 8px 8px; background: color-mix(in srgb, var(--dsw-alias-label-primary, #0f1115) 3.2%, var(--dsw-alias-bg-layer-1, #ffffff)); border-right: 1px solid var(--dsw-alias-border-l1, rgba(15,23,42,.06)); }
.t3ep-rail-title { padding: 0 12px 8px; font-size: 11px; line-height: 16px; font-weight: 550; letter-spacing: .03em; color: var(--dsw-alias-label-tertiary, #8e95a3); }
.t3ep-rail-list { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 3px; padding: 2px 4px 6px; scrollbar-width: thin; }
.t3ep-rail-item { position: relative; display: flex; align-items: center; gap: 8px; flex: 0 0 auto; width: 100%; min-height: 34px; padding: 6px 11px; border: 0; border-radius: 9px; background: transparent; box-shadow: none; color: var(--dsw-alias-label-secondary, #61666b); font-size: 12.5px; line-height: 18px; font-weight: 450; text-align: left; cursor: pointer; transition: background-color .14s ease, color .14s ease; }
.t3ep-rail-item:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary, #0f1115) 4.5%, transparent); color: var(--dsw-alias-label-primary, #0f1115); }
/* Clear optical glass capsule: neutral tint only (no blue/pink color cast), thin rim highlight, soft contact shadow. */
.t3ep-rail-item[aria-current="true"] {
  background: linear-gradient(180deg, rgba(255,255,255,.94) 0%, rgba(250,251,253,.80) 50%, rgba(244,246,250,.78) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,1),
    inset 0 -1px 0 rgba(255,255,255,.7),
    0 0 0 .5px rgba(15,23,42,.065),
    0 1px 2px rgba(15,23,42,.045),
    0 4px 10px -4px rgba(15,23,42,.09);
  -webkit-backdrop-filter: blur(14px) saturate(135%);
  backdrop-filter: blur(14px) saturate(135%);
  color: var(--dsw-alias-label-primary, #0f1115);
  font-weight: 560;
}
/* 1px optical rim on top of the fill: bright at top-left, faint shade through middle, bright bottom-right. */
.t3ep-rail-item[aria-current="true"]::after {
  content: ''; position: absolute; inset: 0; border-radius: inherit; padding: 1px; pointer-events: none;
  background: linear-gradient(155deg, rgba(255,255,255,.95) 0%, rgba(15,23,42,.045) 42%, rgba(15,23,42,.06) 68%, rgba(255,255,255,.85) 100%);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
}
.t3ep-rail-item::before { content: none; }
.t3ep-rail-item > :not(.t3ep-rail-name):not(.t3ep-rail-star), .t3ep-rail-name > :not(:only-child) { display: none !important; }
.t3ep-rail-item img, .t3ep-rail-item svg:not(.t3ep-rail-star) { display: none !important; }
.t3ep-rail-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.t3ep-rail-divider { flex: 0 0 auto; height: 1px; margin: 5px 11px; background: var(--dsw-alias-border-l1, rgba(15,23,42,.06)); }
.t3ep-glyph { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 23px; height: 23px; border-radius: 6px; background: color-mix(in srgb, var(--t3ep-mark) 17%, transparent); color: var(--t3ep-mark); font-size: 9px; line-height: 1; font-weight: 700; letter-spacing: -.015em; }
.t3ep-rail-star { flex: 0 0 auto; width: 13px; height: 13px; color: var(--dsw-alias-label-secondary, #aab3c1); opacity: .85; }
.t3ep-rail-favorites[aria-current="true"] .t3ep-rail-star { color: #c88912; opacity: 1; }
body[data-ds-dark-theme] .t3ep-rail { background: color-mix(in srgb, #000000 18%, var(--dsw-alias-bg-layer-1, #232324)); border-right-color: rgba(255,255,255,.06); }
body[data-ds-dark-theme] .t3ep-rail-item { color: var(--dsw-alias-label-secondary, #b8bcc4); }
body[data-ds-dark-theme] .t3ep-rail-item:hover { background: rgba(255,255,255,.045); color: var(--dsw-alias-label-primary, #f9fafb); }
body[data-ds-dark-theme] .t3ep-rail-item[aria-current="true"] {
  background: linear-gradient(180deg, rgba(255,255,255,.115) 0%, rgba(255,255,255,.058) 52%, rgba(255,255,255,.08) 100%);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.11),
    0 0 0 .5px rgba(0,0,0,.3),
    0 1px 2px rgba(0,0,0,.34),
    0 4px 12px -4px rgba(0,0,0,.45);
  -webkit-backdrop-filter: blur(16px) saturate(145%);
  backdrop-filter: blur(16px) saturate(145%);
  color: var(--dsw-alias-label-primary, #f9fafb);
}
body[data-ds-dark-theme] .t3ep-rail-item[aria-current="true"]::after {
  background: linear-gradient(155deg, rgba(255,255,255,.28) 0%, rgba(255,255,255,.08) 36%, rgba(255,255,255,.035) 68%, rgba(255,255,255,.15) 100%);
}
body[data-ds-dark-theme] .t3ep-rail-divider { background: rgba(255,255,255,.06); }
.t3ep-main { flex: 1 1 auto; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
.t3ep-search { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; min-height: 49px; margin: 0 14px; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.085)); transition: border-color .14s ease; }
.t3ep-search:focus-within { border-bottom-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #7da8ff) 65%, transparent); }
.t3ep-search-icon { flex: 0 0 auto; color: var(--dsw-alias-label-tertiary, #8995a7); }
.t3ep-search-input { flex: 1; min-width: 0; height: 32px; padding: 0; border: 0; outline: none !important; box-shadow: none !important; background: transparent; color: var(--dsw-alias-label-primary, #eceef4); font-size: 13px; font-weight: 400; appearance: none; -webkit-appearance: none; }
.t3ep-search-input::placeholder { color: var(--dsw-alias-label-tertiary, #818c9d); opacity: 1; }
.t3ep-search-input:focus, .t3ep-search-input:focus-visible { outline: none !important; box-shadow: none !important; border-color: transparent !important; }
.t3ep-search-hint { flex: 0 0 auto; color: var(--dsw-alias-label-tertiary, #7d8797); font-size: 10.5px; white-space: nowrap; }
.t3ep-search-clear { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 24px; height: 24px; border: 0; border-radius: 6px; background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 6%, transparent); color: var(--dsw-alias-label-secondary, #b3bac7); cursor: pointer; }
.t3ep-search-clear:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 12%, transparent); }
.t3ep-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 6px 8px 7px; scrollbar-width: thin; scrollbar-color: var(--dsw-alias-border-l3, #505463) transparent; }
.t3ep-list::-webkit-scrollbar { width: 5px; }
.t3ep-list::-webkit-scrollbar-thumb { background: var(--dsw-alias-border-l3, #505463); border-radius: 5px; }
.t3ep-section-head { display: flex; align-items: center; gap: 6px; padding: 4px 9px; min-height: 25px; color: var(--dsw-alias-label-tertiary, #8e96a6); font-size: 10.5px; line-height: 15px; font-weight: 550; }
.t3ep-section-glyph { width: 17px; height: 17px; border-radius: 5px; font-size: 7px; }
.t3ep-section-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.t3ep-section-count { flex: 0 0 auto; margin-left: auto; font-size: 10px; font-weight: 400; font-variant-numeric: tabular-nums; }
.t3ep-row { display: flex; align-items: center; min-height: 54px; border-radius: 10px; padding: 0 2px 0 0; transition: background-color .1s ease; }
.t3ep-row + .t3ep-row { margin-top: 2px; }
.t3ep-row.t3ep-selected { background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 8%, transparent); }
.t3ep-row.t3ep-active { box-shadow: inset 0 0 0 1.5px var(--dsw-alias-border-selected, var(--dsw-focus-ring-color, #6fa8ff)); }
@media (hover: hover) {
  .t3ep-row:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 5%, transparent); }
  .t3ep-row.t3ep-selected:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 10%, transparent); }
}
.t3ep-model { flex: 1; min-width: 0; align-self: stretch; display: flex; align-items: center; gap: 8px; padding: 7px 8px 7px 10px; border: 0; border-radius: 10px; background: transparent; color: inherit; text-align: left; cursor: pointer; }
.t3ep-model:disabled { cursor: default; opacity: .65; }
.t3ep-model-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.t3ep-model-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-primary, #eceef4); font-size: 13px; line-height: 18px; font-weight: 500; }
.t3ep-model-meta { display: flex; align-items: center; gap: 5px; min-width: 0; color: var(--dsw-alias-label-tertiary, #939baa); font-size: 11px; line-height: 15px; }
.t3ep-row-glyph { width: 16px; height: 16px; border-radius: 4px; font-size: 7px; }
.t3ep-meta-text, .t3ep-meta-note { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.t3ep-row-end { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; }
.t3ep-check { color: var(--dsw-alias-label-primary, #eef3ff); flex: 0 0 auto; }
.t3ep-kbd { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; height: 20px; min-width: 29px; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.085)); border-radius: 5px; background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 3%, transparent); color: var(--dsw-alias-label-tertiary, #8a93a1); font: 500 10px/1 var(--dsw-font-family, inherit); font-variant-numeric: tabular-nums; }
.t3ep-star { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; width: 29px; height: 29px; margin-right: 2px; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-tertiary, #8a93a1); cursor: pointer; }
.t3ep-star:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 7%, transparent); color: var(--dsw-alias-label-secondary, #c0c7d3); }
.t3ep-star.t3ep-starred { color: var(--dsw-alias-state-warn-primary, #f0bb4d); }
.t3ep-star:disabled { opacity: .5; cursor: default; }
.t3ep-status { padding: 12px; color: var(--dsw-alias-label-tertiary, #8e96a5); font-size: 12px; }
.t3ep-alert { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 6px 8px 0; padding: 6px 8px; border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e67880) 12%, transparent); color: var(--dsw-alias-label-secondary, #bdc4cf); font-size: 11px; line-height: 16px; }
.t3ep-warn { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #f0bb4d) 11%, transparent); }
.t3ep-retry { flex: 0 0 auto; padding: 2px 5px; border: 0; border-radius: 5px; background: transparent; color: var(--dsw-alias-link, #8bb6ff); font: inherit; cursor: pointer; }
.t3ep-retry:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 7%, transparent); }
.t3ep-results { min-height: 100%; }
.t3ep-empty { flex: 1 1 auto; min-height: 146px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 16px 20px; gap: 5px; text-align: center; }
.t3ep-empty-mark { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin-bottom: 3px; border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 5%, transparent); color: var(--dsw-alias-label-tertiary, #8c98aa); }
.t3ep-empty-title { color: var(--dsw-alias-label-secondary, #c4cad5); font-size: 12px; line-height: 18px; font-weight: 500; }
.t3ep-empty-hint { margin: 0; max-width: 250px; color: var(--dsw-alias-label-tertiary, #8e98a8); font-size: 11px; line-height: 17px; }
.t3ep-empty-action { margin-top: 4px; padding: 3px 8px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-link, #87afff); font-size: 11px; cursor: pointer; }
.t3ep-empty-action:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 6%, transparent); }
.t3ep-effort { flex: 0 0 auto; padding: 10px 16px 7px; border-top: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.085)); background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #16191f) 22%, transparent); }
.t3ep-effort[data-disabled] { opacity: .64; }
.t3ep-effort-head { display: flex; align-items: center; justify-content: space-between; min-height: 20px; gap: 8px; }
.t3ep-effort-title { display: inline-flex; align-items: center; gap: 5px; color: var(--dsw-alias-label-tertiary, #929caa); font-size: 11px; line-height: 16px; font-weight: 500; }
.t3ep-effort-title svg { color: var(--dsw-alias-label-tertiary, #7d91b0); }
.t3ep-effort-value { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
.t3ep-effort-preview { color: var(--t3ep-effort-color, #bfb2ff); font-size: 12.5px; line-height: 18px; font-weight: 600; }
.t3ep-auto { padding: 1px 5px; border: 0; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary, #a9b5c9); font-size: 10px; line-height: 16px; font-weight: 500; cursor: pointer; }
.t3ep-auto:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 7%, transparent); }
.t3ep-auto[aria-pressed="true"] { color: var(--dsw-alias-link, #a9c7ff); }
.t3ep-auto:disabled { cursor: default; }
.t3ep-track { position: relative; height: 30px; margin: 7px 0 1px; padding: 0; border-radius: 999px; background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 10%, transparent); box-shadow: inset 0 1px 2px rgba(0,0,0,.28), inset 0 0 0 1px var(--dsw-alias-border-l1, rgba(255,255,255,.03)); cursor: pointer; touch-action: none; user-select: none; -webkit-user-select: none; outline: none; }
.t3ep-track:focus-visible { box-shadow: inset 0 1px 2px rgba(0,0,0,.28), 0 0 0 2px color-mix(in srgb, var(--t3ep-focus-ring) 70%, transparent); }
.t3ep-effort[data-disabled] .t3ep-track { cursor: default; }
.t3ep-track-fill { position: absolute; inset: 0; overflow: hidden; border-radius: inherit; pointer-events: none; clip-path: inset(0 calc(100% - var(--t3ep-fill)) 0 0 round 999px); background: linear-gradient(90deg, #4b91f5 0%, #6d86fc 45%, #966bff 76%, #b77dfd 100%); }
.t3ep-track-fill::after { content: ''; position: absolute; inset: 0; opacity: calc(.10 + .14 * var(--t3ep-energy)); background: linear-gradient(90deg, transparent, rgba(240,217,255,.8)); }
.t3ep-sparks { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; clip-path: inset(0 calc(100% - var(--t3ep-fill)) 0 0 round 999px); pointer-events: none; }
.t3ep-sparks i { position: absolute; width: 3px; height: 3px; border-radius: 50%; background: #fff; box-shadow: 0 0 4px rgba(255,255,255,.7); opacity: 0; animation: t3ep-drift var(--t3ep-drift) linear var(--t3ep-delay) infinite; }
.t3ep-sparks i.small { width: 2px; height: 2px; }
.t3ep-sparks i.cross { width: 5px; height: 5px; background: #fff5ff; clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%); box-shadow: none; }
.t3ep-tick { position: absolute; top: 50%; width: 3px; height: 3px; margin: -1.5px 0 0 -1.5px; border-radius: 50%; background: rgba(255,255,255,.24); pointer-events: none; }
.t3ep-tick[data-on] { background: rgba(255,255,255,.74); }
.t3ep-thumb { position: absolute; top: 3px; left: 0; width: 24px; height: 24px; border-radius: 8px; background: linear-gradient(180deg, #fff, #e1e7f2); box-shadow: 0 2px 6px rgba(4,10,27,.35), 0 0 12px rgba(155,130,255,calc(var(--t3ep-energy) * .32)); pointer-events: none; }
.t3ep-effort[data-dragging] .t3ep-effort-preview { color: #e0d5ff; }
.t3ep-labels { position: relative; height: 18px; margin-top: 3px; }
.t3ep-label { position: absolute; top: 2px; padding: 0 2px; color: var(--dsw-alias-label-tertiary, #8a94a3); font-size: 10px; line-height: 15px; white-space: nowrap; pointer-events: none; }
.t3ep-label[data-on] { color: var(--dsw-alias-label-secondary, #bfc7d5); }
.t3ep-panel-mobile { flex-direction: column; border-radius: 16px; }
.t3ep-panel-mobile .t3ep-rail { flex: 0 0 auto; padding: 9px 8px; border-right: 0; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,.08)); }
.t3ep-panel-mobile .t3ep-rail-title { display: none; }
.t3ep-panel-mobile .t3ep-rail-list { flex-direction: row; overflow-x: auto; gap: 4px; }
.t3ep-panel-mobile .t3ep-rail-item { width: auto; min-width: max-content; min-height: 36px; padding: 5px 8px; }

.t3ep-panel-mobile .t3ep-rail-divider { width: 1px; height: 23px; margin: 6px 4px; }
.t3ep-panel-mobile .t3ep-glyph { width: 22px; height: 22px; }
.t3ep-panel-mobile .t3ep-main { flex: 1; }
.t3ep-panel-mobile .t3ep-search { min-height: 44px; }
.t3ep-panel-mobile .t3ep-model { min-height: 48px; }
.t3ep-panel-mobile .t3ep-search-input { font-size: 16px; }
.t3ep-panel-mobile .t3ep-row-glyph { display: none; }
.t3ep-toast { position: absolute; right: 0; bottom: calc(100% + 8px); z-index: 1200; max-width: min(320px, calc(100vw - 24px)); padding: 8px 10px; border-radius: 10px; background: var(--dsw-alias-bg-overlay, var(--dsw-specific-menu, #2a2f3a)); box-shadow: var(--dsw-elevation-prominent, 0 6px 24px rgba(0,0,0,.32)); color: var(--dsw-alias-label-secondary, #c2c9d4); font: 12px/1.4 var(--dsw-font-family, inherit); }
@keyframes t3ep-drift { from { transform: translateX(0); opacity: 0; } 12% { opacity: .85; } 75% { opacity: .65; } to { transform: translateX(-80px) translateY(-2px); opacity: 0; } }
@keyframes t3ep-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .t3ep-panel *, .t3ep-panel *::before, .t3ep-panel *::after { animation: none !important; transition: none !important; } .t3ep-sparks { display: none; } }
@media (hover: none) { .t3ep-row:hover { background: transparent; } .t3ep-row.t3ep-selected { background: color-mix(in srgb, var(--dsw-alias-label-primary, #fff) 8%, transparent); } .t3ep-star { width: 36px; height: 36px; } }
`

    // ---------------------------------------------------------------- wire up
    const inject = ['slots', 'locale', 'sessions', 'modelDirectories']

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { en: EN, zh: ZH }), 't3-effort-picker: dictionaries')
      ctx.effect(() => {
        const tag = document.createElement('style')
        tag.dataset.t3EffortPicker = ''
        tag.textContent = CSS
        document.head.appendChild(tag)
        return () => { tag.remove() }
      }, 't3-effort-picker: styles')
      ctx.effect(() => {
        window.addEventListener('keydown', onToggleKeyDown, true)
        return () => { window.removeEventListener('keydown', onToggleKeyDown, true) }
      }, 't3-effort-picker: toggle chord')
      const favorites = createFavoritesStore()
      const activeLanguage = () => /^zh/i.test(ctx.locale.getSnapshot?.().active ?? document.documentElement.lang ?? '') ? 'zh' : 'en'
      ctx.slots.inject('conversation.input.model', () => ctx.slots.register({
        name: 'conversation.input.model',
        priority: -1,
        locale: NS,
        inject: sessionId => {
          const directory = ctx.modelDirectories.directoryFor(sessionId)
          const available = ctx.sessions.subagentAddress(sessionId) === undefined || ctx.sessions.subagentAddress(sessionId).mode === 'continuable'
          return {
            available, directory: directory.store, favorites, language: activeLanguage(),
            load: () => { if (available) directory.load().catch(() => { /* store reports load failures */ }) },
            select: selection => available ? directory.select(selection) : Promise.resolve(undefined),
          }
        },
      }, ModelPicker))
      // Ambient provider label in the composer status dock (after activity/usage pills,
      // before the context meter) using the exact same tertiary text color.
      ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
        name: 'conversation.composer.dock',
        id: 't3ep-provider',
        order: 2,
        locale: NS,
        inject: sessionId => {
          const directory = ctx.modelDirectories.directoryFor(sessionId)
          return { directory: directory.store, language: activeLanguage() }
        },
      }, ProviderDockLabel))
    }

    // Test seams: pure helpers only; no runtime code calls this export.
    return { inject, apply, __internals: { resolveReasoning, triggerEffortTag, effortTone, dockProviderLabel, scoreModel, draftIndexAt, providerName, providerInitials } }
  },
})
