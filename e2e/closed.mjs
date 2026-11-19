// Drives our UI in the production build, where it lives in CLOSED shadow
// roots that Playwright locators and page scripts cannot see into. The
// DevTools protocol can, so we find nodes through it and then act with real
// mouse clicks at their on-screen position, exactly as a user would.
//
//   const ui = await closedUI(page);
//   const bar = ui.loc('.bb-card', { host: '[data-boligbok="card"]', hostIndex: 1 });
//   await bar.loc('button[aria-label="Merkelapper"]').click();
//   await ui.loc('.bb-pop .bb-mark', { hasText: 'Kanskje' }).click();
//
// A locator is lazy: it is resolved again on every call, so it survives
// re-renders. Every action waits up to `timeout` ms for the element.

export const OURS = '[data-boligbok]';

export async function closedUI(page, { timeout = 5000 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  page.on('framenavigated', (f) => f === page.mainFrame() && cdp.send('DOM.enable').catch(() => {}));

  /** Shadow-root node ids of the hosts matching `hostSel`, in document order. */
  async function roots(hostSel) {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: hostSel });
    const want = new Set(nodeIds);
    const found = [];
    const walk = (n) => {
      if (want.has(n.nodeId) && n.shadowRoots?.length) found.push(n.shadowRoots[0].nodeId);
      for (const c of n.children ?? []) walk(c);
      for (const s of n.shadowRoots ?? []) walk(s);
    };
    walk(root);
    return found;
  }

  async function call(nodeId, fn, arg) {
    const { object } = await cdp.send('DOM.resolveNode', { nodeId });
    const res = await cdp.send('Runtime.callFunctionOn', {
      objectId: object.objectId,
      functionDeclaration: `function (arg) { return (${fn.toString()})(this, arg); }`,
      arguments: [{ value: arg }],
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text);
    return res.result.value;
  }

  /** Resolves a chain of steps to the matching node ids. */
  async function resolveSteps(steps) {
    let scope = null; // null = start from our hosts' roots
    for (const s of steps) {
      if (s.nth !== undefined) {
        scope = scope[s.nth === -1 ? scope.length - 1 : s.nth] !== undefined ? [scope[s.nth === -1 ? scope.length - 1 : s.nth]] : [];
        continue;
      }
      const bases = scope ?? (await roots(s.host ?? OURS)).filter((_, i) => s.hostIndex === undefined || i === s.hostIndex);
      let ids = [];
      for (const b of bases) ids.push(...(await cdp.send('DOM.querySelectorAll', { nodeId: b, selector: s.sel })).nodeIds);
      if (s.hasText !== undefined) {
        const keep = [];
        for (const id of ids) if (await call(id, (el, t) => (el.textContent ?? '').includes(t), s.hasText)) keep.push(id);
        ids = keep;
      }
      if (s.visible) {
        const keep = [];
        for (const id of ids) if (await call(id, (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length))) keep.push(id);
        ids = keep;
      }
      scope = ids;
    }
    return scope ?? [];
  }

  function make(steps) {
    const one = async () => {
      const end = Date.now() + timeout;
      for (;;) {
        const ids = await resolveSteps(steps).catch(() => []);
        if (ids.length) return ids[0];
        if (Date.now() > end) throw new Error(`closedUI: nothing matches ${JSON.stringify(steps)}`);
        await page.waitForTimeout(100);
      }
    };
    const box = async (scroll = true) => {
      const id = await one();
      if (scroll) await cdp.send('DOM.scrollIntoViewIfNeeded', { nodeId: id }).catch(() => {});
      const { model } = await cdp.send('DOM.getBoxModel', { nodeId: id });
      const q = model.border;
      const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
      const x = Math.min(...xs), y = Math.min(...ys);
      return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
    };
    return {
      loc: (sel, opts = {}) => make([...steps, { sel, ...opts }]),
      nth: (i) => make([...steps, { nth: i }]),
      first: () => make([...steps, { nth: 0 }]),
      last: () => make([...steps, { nth: -1 }]),
      count: async () => (await resolveSteps(steps).catch(() => [])).length,
      boundingBox: () => box(false).catch(() => null),
      scrollIntoViewIfNeeded: () => box(true).then(() => {}),
      /** A real mouse click at the centre of the element, as a user would. */
      async click() {
        const b = await box(true);
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      },
      async hover() {
        const b = await box(true);
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      },
      focus: async () => call(await one(), (el) => el.focus()),
      innerText: async () => call(await one(), (el) => el.innerText),
      getAttribute: async (name) => call(await one(), (el, n) => el.getAttribute(n), name),
      /** Runs `fn(el, arg)` on the element inside the closed root. */
      evaluate: async (fn, arg) => call(await one(), fn, arg),
    };
  }

  return {
    /** Finds `sel` inside our shadow roots (all of them, or `host` / `hostIndex`). */
    loc: (sel, opts = {}) => make([{ sel, ...opts }]),
    /** Number of our hosts matching `hostSel` that have a shadow root. */
    hosts: async (hostSel = OURS) => (await roots(hostSel)).length,
  };
}
