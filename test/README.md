# Regression tests

The plugin has no runtime npm dependencies. Its browser bundle is loaded into
jsdom with real React 19; tests call the registered composer component and
exercise DOM/ARIA state, store interactions, and pointer/keyboard events.

The test-only tooling is deliberately kept out of the plugin. In this workspace
it was installed in `../model-picker-work/tooling`. To set it up on another machine:

```sh
npm --prefix ../model-picker-work/tooling install --no-save --ignore-scripts react@19.2.0 react-dom@19.2.0 jsdom@26.1.0
npm test
# or point at another directory containing react, react-dom and jsdom:
T3EP_TEST_DEPS=/path/to/tooling npm test
```

Coverage includes model search/ranking, favorites persistence, per-provider
model filtering, effort metadata (defaults, Auto, Off, no metadata), continuous
pointer draft without premature commit, release commit, pointer cancellation,
keyboard stepping, pending/superseded selection handling, error rollback/retry,
the global open/close shortcut, the trigger arrangement (model name then
colored effort tag, no provider chip), sync with level changes, no tag for
models without levels, the per-level hue table for Off/Low/Medium/High/
Extra High/Max/Auto, the text-only provider rail (no avatar squares or
count badges), and the `engines.dsh` range covering both DSH 0.3.0-rc and
0.4.0 releases.

These are offline component tests. Live checks in the installed DSH Web page
were recorded in the project handoff notes; jsdom geometry is not a substitute
for a browser screenshot or a real pointer drag.
