// Interpolations in this helper are escaped by default; use DOM APIs for trusted markup.
export function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

const TRUSTED = Symbol('trusted-html');
export function trusted(markup) { return { [TRUSTED]: true, value: String(markup) }; }

export function html(strings, ...values) {
  return strings.reduce((output, chunk, index) =>
    output + chunk + (index < values.length
      ? (values[index] && values[index][TRUSTED] ? values[index].value : escapeHTML(values[index]))
      : ''), '');
}

export function setHTML(element, value) {
  element.innerHTML = value;
}
