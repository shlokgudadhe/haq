// Everything about her stays on this phone (localStorage). No server database.

const KEY = 'haq.v1';

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

function write(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Private mode or full storage: the app still works for this visit.
  }
}

export const storage = {
  get result() {
    return read().result ?? null;
  },
  saveResult(result) {
    write({ ...read(), result });
  },
  get settings() {
    return { language: 'hi', slow: false, ...read().settings };
  },
  saveSettings(settings) {
    write({ ...read(), settings: { ...this.settings, ...settings } });
  },
  isTicked(schemeId, docId) {
    return Boolean(read().ticks?.[`${schemeId}:${docId}`]);
  },
  setTick(schemeId, docId, on) {
    const data = read();
    data.ticks = { ...data.ticks, [`${schemeId}:${docId}`]: on };
    write(data);
  },
  /** Conversations, newest first, at most 20. */
  get chats() {
    return read().chats ?? [];
  },
  saveChat(chat) {
    const data = read();
    const others = (data.chats ?? []).filter((c) => c.id !== chat.id);
    data.chats = [chat, ...others].slice(0, 20);
    write(data);
  },
  /** For shared phones: remove her details and checklist. */
  clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* nothing to remove */
    }
  },
};
