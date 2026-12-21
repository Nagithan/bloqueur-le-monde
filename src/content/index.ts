import { compileRules } from '../core/model.ts';
import type { Snapshot } from '../core/model.ts';
import { Client } from '../shared/client.ts';
import { button, el, icon } from '../shared/dom.ts';
import { DISCUSSION_SELECTOR, ROOT_SELECTOR, getDiscussion, own, readComment, themeOf } from './adapter.ts';
import { blockComment, dismissToast, openManager, toast } from './ui.ts';

if (location.origin === 'https://www.lemonde.fr' && window === window.top) start();
function start(): void {
  let snapshot: Snapshot | undefined;
  let decide: ReturnType<typeof compileRules> | undefined;
  let discussion: HTMLElement | null = null;
  let discussionKey = '';
  let settingsOpened = false;
  const renderedRoots = new Set<HTMLElement>();
  const boundButtons = new WeakSet<HTMLButtonElement>();
  const boundAccountShortcuts = new WeakSet<HTMLElement>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let processing = false;
  let stopped = false;
  let observer: MutationObserver;
  const client = new Client(message => { if (discussion) toast(message, themeOf(discussion)); });
  let rerender = false;
  const schedule = () => { if (processing) { rerender = true; return; } if (!stopped && timer === undefined) timer = setTimeout(() => { timer = undefined; void render(); }, 30); };
  const isOwned = (node: Node) => { const element = node instanceof Element ? node : node.parentElement; return !!element?.closest('[data-blm-owned],[data-blm-ui]'); };
  observer = new MutationObserver(records => {
    for (const record of records) {
      if (isOwned(record.target)) continue;
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      const important = target && (target === document.documentElement || target === document.body || target.closest(DISCUSSION_SELECTOR));
      const structure = [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element && !isOwned(node) && (node.matches(DISCUSSION_SELECTOR) || !!node.querySelector(DISCUSSION_SELECTOR)));
      const account = [...record.addedNodes].some(node => node instanceof Element && (node.matches('a[href^="https://compte.lemonde.fr"]') || !!node.querySelector('a[href^="https://compte.lemonde.fr"]')));
      if (important || structure || account) { schedule(); break; }
    }
  });
  const observe = () => observer.observe(document.documentElement, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['data-active', 'data-comment-id', 'data-author-id', 'data-count', 'class', 'hidden', 'data-theme', 'data-color-scheme', 'aria-hidden'],
    characterData: true,
  });
  observe();
  function cleanup(): void {
    for (const root of renderedRoots) {
      root.removeAttribute('data-blm-hidden-thread');
      root.querySelectorAll('.blm-block-button').forEach(node => node.remove());
    }
    renderedRoots.clear();
  }
  async function render(): Promise<void> {
    if (processing) return;
    // Keep settings and recovery reachable even when saved preferences cannot load.
    addAccountShortcut();
    if (location.hash !== '#blm-settings') settingsOpened = false;
    else if (!settingsOpened) { settingsOpened = true; openManager(client); }
    if (!snapshot || !decide) return;
    processing = true; observer.disconnect();
    const revisionAtStart = snapshot.state.revision;
    let rootsAtStart = 0;
    try {
      const next = getDiscussion(); const key = `${location.pathname}${location.search}`;
      if (next !== discussion || key !== discussionKey) { cleanup(); discussion = next; discussionKey = key; }
      if (!discussion) return;
      const nodes = [...discussion.querySelectorAll<HTMLElement>(ROOT_SELECTOR)];
      const current = new Set(nodes);
      rootsAtStart = nodes.length;
      const nativeStyles = new Map<string, { font: string; color: string }>();
      for (const report of discussion.querySelectorAll<HTMLElement>('.ds-comment-meta__link--report,.comment__report,[data-action="report"]')) {
        if (!nativeStyles.has(report.className)) { const css = getComputedStyle(report); nativeStyles.set(report.className, { font: css.font, color: css.color }); }
      }
      for (let index = 0; index < nodes.length; index++) {
        const root = nodes[index];
        const view = readComment(root);
        if (!view) {
          root.removeAttribute('data-blm-hidden-thread');
          own(root, '.blm-block-button').forEach(node => node.remove());
          renderedRoots.delete(root);
          continue;
        }
        renderedRoots.add(root);
        const isBlocked = decide(view.author).blocked;
        // Hide the whole subtree while keeping replies and drafts in the host DOM.
        root.toggleAttribute('data-blm-hidden-thread', isBlocked);
        let previous: HTMLButtonElement | null = own<HTMLButtonElement>(root, '.blm-block-button')[0] ?? null;
        if (previous && !boundButtons.has(previous)) { previous.remove(); previous = null; }
        if (!isBlocked && snapshot.state.settings.enabled && view.report) {
          if (!previous) {
            const block = button('Bloquer cet utilisateur', () => { const latest = readComment(root); if (latest) blockComment(client, latest, block); }, 'blm-block-button', 'block');
            block.setAttribute('data-blm-owned', ''); block.setAttribute('aria-label', `Bloquer cet utilisateur : ${view.author.name}`);
            const native = nativeStyles.get(view.report.className); if (native) { block.style.font = native.font; block.style.color = native.color; }
            boundButtons.add(block);
            view.report.before(block);
          } else { previous.setAttribute('aria-label', `Bloquer cet utilisateur : ${view.author.name}`); const native = nativeStyles.get(view.report.className); if (native) { previous.style.font = native.font; previous.style.color = native.color; } if (previous.nextElementSibling !== view.report) view.report.before(previous); }
        } else previous?.remove();
        if (index > 0 && index % 150 === 0) {
          // Observe host changes while yielding. A same-size rebuild or author change
          // must schedule another pass even when the number of comments is unchanged.
          observe();
          await new Promise<void>(resolve => setTimeout(resolve, 0));
          observer.disconnect();
        }
      }
      for (const root of renderedRoots) if (!current.has(root) || !root.isConnected) {
        root.removeAttribute('data-blm-hidden-thread');
        renderedRoots.delete(root);
      }
    } finally {
      processing = false;
      if (!stopped) observe();
      if (rerender || revisionAtStart !== snapshot?.state.revision || getDiscussion() !== discussion || (discussion && discussion.querySelectorAll(ROOT_SELECTOR).length !== rootsAtStart)) { rerender = false; schedule(); }
    }
  }
  function addAccountShortcut(): void {
    for (const context of document.querySelectorAll<HTMLElement>('[data-component*="account"],.ds-account,.ds-header__account,.account,.js-user-connexion')) {
      if (context.closest('[data-blm-ui]')) continue;
      const existing = context.querySelector<HTMLElement>('.blm-account-link');
      if (existing && boundAccountShortcuts.has(existing)) continue;
      existing?.remove();
      const link = context.querySelector<HTMLAnchorElement>('a[href^="https://compte.lemonde.fr"]');
      if (!link?.parentElement) continue;
      const shortcut = button('', () => openManager(client, shortcut), 'Connexion__link blm-account-link');
      shortcut.append(el('div', {}, el('span', { class: 'Connexion__label' }, icon('settings'), 'Commentateurs masqués (Extension)')));
      shortcut.setAttribute('data-blm-owned', '');
      boundAccountShortcuts.add(shortcut);
      // The current host groups subscription details in this header. Keep the local
      // preference shortcut as its sibling, outside account-identifying content.
      const header = link.closest('.Connexion__account');
      if (header && context.contains(header)) header.after(shortcut); else link.parentElement.append(shortcut);
    }
  }
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id === chrome.runtime.id && message?.type === 'blm-open-settings') { openManager(client); respond(true); }
  });
  client.subscribe(next => { if (snapshot && next.state.revision !== snapshot.state.revision) dismissToast(); snapshot = next; decide = compileRules(next); schedule(); });
  void client.send({ type: 'get' }).catch(error => { if (getDiscussion()) toast(error.message, themeOf(document.body)); });
  for (const event of ['popstate', 'hashchange', 'pageshow', 'commentsLoaded', 'commentsAdded']) addEventListener(event, schedule);
  document.addEventListener('commentsLoaded', schedule);
  document.addEventListener('commentsAdded', schedule);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { void client.send({ type: 'get' }).catch(() => undefined); schedule(); } });
  addEventListener('pagehide', event => { if (!(event as PageTransitionEvent).persisted) { stopped = true; clearTimeout(timer); observer.disconnect(); client.close(); } });
  schedule();
}
