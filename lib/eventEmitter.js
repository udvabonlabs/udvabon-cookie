/**
 * Lightweight EventEmitter for popup, side panel, devtools, and options sync.
 */
export class EventEmitter {
  constructor() {
    this._listeners = new Map();
  }

  on(event, fn) {
    if (typeof fn !== 'function') {
      return this;
    }
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(fn);
    return this;
  }

  off(event, fn) {
    const set = this._listeners.get(event);
    if (set) {
      set.delete(fn);
      if (set.size === 0) {
        this._listeners.delete(event);
      }
    }
    return this;
  }

  emit(event, ...args) {
    const set = this._listeners.get(event);
    if (!set) {
      return;
    }
    for (const fn of [...set]) {
      try {
        fn(...args);
      } catch (err) {
        console.error(`Error in listener for "${event}":`, err);
      }
    }
  }
}
