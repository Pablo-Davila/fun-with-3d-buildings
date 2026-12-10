// A new element with an optional class and text.
export const el = (tag, className, text) =>
  Object.assign(document.createElement(tag), className ? { className } : {}, text != null ? { textContent: text } : {});
