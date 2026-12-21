export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string | undefined | null)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  for (const child of children) if (child !== undefined && child !== null) node.append(child);
  return node;
}
export function button(text: string, action: () => void, className = 'button', symbol?: IconName): HTMLButtonElement {
  const node = el('button', { type: 'button', class: className }, symbol ? icon(symbol) : undefined, text); node.addEventListener('click', event => { if (userEvent(event)) action(); }); return node;
}
// On the host site, a script-generated click/change must not change private preferences.
export function userEvent(event: Event): boolean { return location.protocol === 'chrome-extension:' || event.isTrusted; }
export function activeElement(root: HTMLElement | ShadowRoot): Element | null {
  const tree = root instanceof ShadowRoot ? root : root.getRootNode();
  return tree instanceof ShadowRoot ? tree.activeElement : document.activeElement;
}
const iconPaths = {
  block: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM6 6l12 12',
  settings: 'M4 6h6m4 0h6M4 12h10m4 0h2M4 18h3m4 0h9M10 4v4m4 2v4m-7 2v4',
  close: 'm6 6 12 12M18 6 6 18',
  undo: 'm8 5-5 5 5 5m-5-5h11a5 5 0 0 1 0 10h-3',
  plus: 'M12 5v14M5 12h14',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  upload: 'M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4',
  trash: 'M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6',
  more: 'm6 9 6 6 6-6',
  merge: 'M6 4v3a5 5 0 0 0 5 5h8m-4-4 4 4-4 4m-9 4v-3a5 5 0 0 1 5-5',
  replace: 'M4 8h16m-4-4 4 4-4 4m4 4H4m4-4-4 4 4 4',
};
export type IconName = keyof typeof iconPaths;
export function icon(name: IconName, size = 16): SVGSVGElement {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  const attrs = {
    class: 'blm-icon', viewBox: '0 0 24 24', width: String(size), height: String(size),
    fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
  };
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, value);
  const path = document.createElementNS(namespace, 'path');
  path.setAttribute('d', iconPaths[name]); svg.append(path);
  return svg;
}
