/* One controller per rendered search panel. Native GET forms remain the fallback. */

// Analytics must never block search: if Shopify's CDN module fails, search still works without the event.
const standardEvents = import('@shopify/standard-events').catch(() => null);

const ALL_RESOURCE_TYPES = 'query,product,collection,page,article';
const PRODUCT_RESOURCE_TYPES = 'query,product';

export default class ThemePredictiveSearch {
  constructor(form, panel, reveal, dismiss) {
    this.reveal = reveal;
    this.dismiss = dismiss;
    this.form = form;
    this.panel = panel;
    this.input = form.querySelector('.search__input');
    this.results = panel.querySelector('[data-predictive-search]');
    this.status = panel.querySelector('[role="status"]');
    this.scope = panel.closest('header-search');
    this.quickSearch = this.scope?.querySelector('.quick-search');
    this.emptyShell = this.scope?.querySelector('.search-not-sugges');
    this.ensureListbox();
    this.initialMarkup = this.results.innerHTML;
    this.revision = 0;
    this.activeIndex = -1;
    this.listeners = new AbortController();
    const options = { signal: this.listeners.signal };
    this.input.setAttribute('role', 'combobox');
    this.input.setAttribute('aria-expanded', 'false');
    this.input.setAttribute('aria-controls', 'predictive-search-results');
    this.input.setAttribute('aria-autocomplete', 'list');
    this.input.setAttribute('aria-haspopup', 'listbox');
    this.input.addEventListener('input', () => this.onInput(), options);
    // Vietnamese (Telex/VNI), CJK... IMEs keep the word in composition until Space/Enter.
    // Keep searching while composing; the flag only stops Enter/arrows from acting on results.
    this.input.addEventListener('compositionstart', () => {
      this.composing = true;
    }, options);
    this.input.addEventListener('compositionend', () => {
      this.composing = false;
      if (this.query !== this.renderedQuery) this.onInput();
    }, options);
    this.input.addEventListener('keydown', (event) => this.onKeydown(event), options);
    this.input.addEventListener('focus', () => this.onFocus(), options);
    this.form.addEventListener('submit', () => this.cancel(), options);
    this.onFocusOut = () => {
      // Wait for the next focus target, but let pointer clicks on links finish.
      clearTimeout(this.focusTimer);
      this.focusTimer = setTimeout(() => {
        const focused = document.activeElement;
        if (!this.form.contains(focused) && !this.panel.contains(focused)) {
          this.cancel();
          this.close();
          this.dismiss?.();
        }
      }, 0);
    };
    this.form.addEventListener('focusout', this.onFocusOut, options);
    this.panel.addEventListener('focusout', this.onFocusOut, options);
  }

  ensureListbox() {
    if (this.results.querySelector('[role="listbox"]')) return;
    const listbox = document.createElement('ul');
    listbox.id = 'predictive-search-results';
    listbox.setAttribute('role', 'listbox');
    listbox.setAttribute('aria-label', this.input.labels?.[0]?.textContent.trim() || this.input.placeholder);
    listbox.hidden = true;
    this.results.append(listbox);
  }

  get query() {
    return this.input.value.trim();
  }

  cancel() {
    clearTimeout(this.timer);
    this.timer = null;
    this.revision += 1;
    this.request?.abort();
    this.request = null;
    this.setLoading(false);
  }

  onInput() {
    // Invalidate on the keystroke, NOT after debounce: old responses cannot flash.
    this.cancel();
    this.close();
    this.status.textContent = '';
    if (!this.query) {
      this.reset();
      return;
    }
    const revision = this.revision;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.search(this.query, revision);
    }, 150);
  }

  onFocus() {
    this.reveal?.();
    if (!this.query || this.timer || this.request) return;
    if (this.renderedQuery === this.query) this.open();
    else this.search(this.query, this.revision);
  }

  async search(query, revision) {
    const request = new AbortController();
    this.request = request;
    this.setLoading(true);
    this.status.textContent = this.panel.dataset.loadingText;
    const update = await this.dispatchSearchUpdate(query);
    try {
      // Liquid routes include the current locale prefix; never construct /search.
      const url = new URL(window.routes.predictive_search_url, window.location.origin);
      url.search = new URLSearchParams({
        q: query,
        // Same scope as the search page: the form's hidden `type` follows settings.search_result.
        'resources[type]': this.form.elements.namedItem('type')?.value === 'product'
          ? PRODUCT_RESOURCE_TYPES
          : ALL_RESOURCE_TYPES,
        'resources[limit]': '5',
        'resources[limit_scope]': 'each',
        // No resources[options]: Search & Discovery decides prefix matching and unavailable products.
        section_id: 'search-predictive-grid',
      }).toString();
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) throw new Error(`Predictive search: ${response.status}`);
      const text = await response.text();
      if (request.signal.aborted || revision !== this.revision || query !== this.query || !this.panel.isConnected) {
        update?.reject(new DOMException('Predictive search superseded', 'AbortError'));
        return;
      }
      const documentFragment = new DOMParser().parseFromString(text, 'text/html');
      const markup = documentFragment.querySelector('[data-predictive-results]');
      if (!markup) throw new Error('Invalid predictive search section');
      this.updateViewAll(markup, query);
      this.results.replaceChildren(markup);
      this.renderedQuery = query;
      this.options = Array.from(this.results.querySelectorAll('[data-predictive-option]'));
      this.panel.classList.add('results');
      this.quickSearch?.classList.add('hidden');
      this.setLoading(false);
      this.status.textContent = markup.querySelector('[data-predictive-announcement]')?.textContent.trim() || '';
      this.open();
      update?.resolve({ totalCount: this.options.length });
    } catch (error) {
      update?.reject(error);
      if (request.signal.aborted || revision !== this.revision) return;
      // Keep native submit usable on network errors or unsupported API locales.
      this.reset();
      this.status.textContent = this.panel.dataset.errorText;
    } finally {
      if (revision === this.revision) {
        this.request = null;
        this.setLoading(false);
      }
    }
  }

  // Shopify standard event, dispatched on the input before the request. Its promise settles exactly once.
  async dispatchSearchUpdate(query) {
    const { SearchUpdateEvent } = (await standardEvents) || {};
    if (!SearchUpdateEvent) return null;
    const update = SearchUpdateEvent.createPromise();
    update.promise.catch(() => {});
    this.input.dispatchEvent(new SearchUpdateEvent({ search: { query }, promise: update.promise }));
    return update;
  }

  // "View all" submits exactly what the search form would submit for this query.
  updateViewAll(markup, query) {
    const link = markup.querySelector('[data-predictive-view-all]');
    if (!link) return;
    const params = new URLSearchParams(new FormData(this.form));
    params.set('q', query);
    const url = new URL(this.form.action, window.location.origin);
    url.search = params.toString();
    link.href = url.href;
  }

  setLoading(loading) {
    this.form.classList.toggle('loading', loading);
    this.panel.classList.toggle('loading', loading);
    this.results.setAttribute('aria-busy', String(loading));
  }

  open() {
    this.emptyShell?.classList.remove('search-hidden');
    this.results.hidden = false;
    // No options (empty result): the listbox is not expanded even though the no-results text shows.
    this.input.setAttribute('aria-expanded', String(Boolean(this.options?.length)));
  }

  close() {
    this.select(-1);
    this.input.setAttribute('aria-expanded', 'false');
    if (this.renderedQuery) this.results.hidden = true;
    this.emptyShell?.classList.add('search-hidden');
  }

  reset() {
    this.close();
    this.renderedQuery = null;
    this.options = [];
    this.results.innerHTML = this.initialMarkup;
    this.results.hidden = false;
    this.panel.classList.remove('results');
    this.quickSearch?.classList.remove('hidden');
  }

  select(index) {
    this.options?.[this.activeIndex]?.setAttribute('aria-selected', 'false');
    this.activeIndex = index;
    const option = this.options?.[index];
    if (option) {
      option.setAttribute('aria-selected', 'true');
      this.input.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    } else {
      this.input.removeAttribute('aria-activedescendant');
    }
  }

  onKeydown(event) {
    if (this.composing || event.isComposing || event.keyCode === 229) return;
    const expanded = this.input.getAttribute('aria-expanded') === 'true';
    const count = this.options?.length || 0;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.cancel();
      this.close();
      this.status.textContent = '';
      this.dismiss?.();
      return;
    }
    if (event.key === 'Tab') {
      // Do not trap focus. Leave links visible until focus has actually left.
      this.select(-1);
      return;
    }
    if (event.key === 'Enter') {
      const option = expanded && this.options?.[this.activeIndex];
      if (option) {
        event.preventDefault();
        this.cancel();
        option.click();
      }
      return; // Without a selection the browser submits the original q.
    }
    if (!count || this.renderedQuery !== this.query) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.open();
      const next = this.activeIndex < 0
        ? (event.key === 'ArrowDown' ? 0 : count - 1)
        : (this.activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + count) % count;
      this.select(next);
    } else if (expanded && this.activeIndex >= 0 && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      this.select(event.key === 'Home' ? 0 : count - 1);
    }
  }

  destroy() {
    this.cancel();
    this.reset();
    this.status.textContent = '';
    clearTimeout(this.focusTimer);
    this.listeners.abort();
    this.input.removeAttribute('role');
    for (const attribute of ['aria-expanded', 'aria-controls', 'aria-autocomplete', 'aria-haspopup', 'aria-activedescendant']) {
      this.input.removeAttribute(attribute);
    }
  }
}
