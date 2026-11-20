import { beforeAll, describe, expect, it } from 'vitest';
import { installTips } from '../src/ui/tips';

// jsdom has no layout: give every element a box so the note can be placed.
function box(el: Element, r: { left: number; top: number; width: number; height: number }) {
  el.getBoundingClientRect = () => ({ ...r, right: r.left + r.width, bottom: r.top + r.height, x: r.left, y: r.top, toJSON() {} }) as DOMRect;
}

// The note only follows keyboard focus; wait out the key window.
function lastKeyLongAgo() {
  const now = performance.now();
  performance.now = () => now + 5000;
}

describe('hover notes', () => {
  let host: HTMLElement;
  let root: ShadowRoot;
  let layer: HTMLElement;
  let btn: HTMLButtonElement;

  beforeAll(() => {
    layer = document.createElement('div');
    document.body.append(layer);
    host = document.createElement('div');
    document.body.append(host);
    root = host.attachShadow({ mode: 'open' });
    btn = document.createElement('button');
    btn.setAttribute('aria-label', 'Velg bort');
    btn.setAttribute('data-bb-tip-title', 'Velg bort');
    btn.setAttribute('data-bb-tip', 'Du ser den ikke i søkene dine lenger.');
    root.append(btn);
    box(btn, { left: 2, top: 4, width: 30, height: 30 });
    installTips(root, () => layer);
  });

  const note = () => layer.querySelector<HTMLElement>('.bb-tip');

  it('shows on keyboard focus, described for screen readers, inside the viewport', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    btn.focus();
    const n = note()!;
    expect(n.classList.contains('is-on')).toBe(true);
    expect(n.textContent).toContain('Du ser den ikke');
    // Near the top edge: drops below, and never starts left of the margin.
    expect(n.classList.contains('bb-tip--below')).toBe(true);
    expect(parseInt(n.style.left)).toBeGreaterThanOrEqual(8);
    const id = btn.getAttribute('aria-describedby')!;
    const desc = root.getElementById(id)!;
    // The title only repeats the button's name, so only the explanation is read.
    expect(desc.textContent).toBe('Du ser den ikke i søkene dine lenger.');
  });

  it('Escape dismisses it and cleans up the description', () => {
    const e = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(note()!.classList.contains('is-on')).toBe(false);
    expect(btn.hasAttribute('aria-describedby')).toBe(false);
  });

  it('does not pop up when focus moves without the keyboard', () => {
    btn.blur();
    lastKeyLongAgo();
    btn.focus();
    expect(note()!.classList.contains('is-on')).toBe(false);
  });
});
