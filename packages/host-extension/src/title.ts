/** The part of `chrome.i18n` the pages use: the extension's own messages in `_locales`, in the browser's language. */
export interface I18nApi {
  getMessage(name: string): string;
}

/**
 * Gives the new tab the browser's own wording for its title ("New Tab", "Új lap"), from the extension's
 * `_locales`. Chrome does not put `__MSG_...__` into a page's HTML, so the page sets it. Without the API (the build
 * previewed outside the extension), or for a message the locales lack, the title stays as the HTML has it.
 */
export function localiseTitle(doc: Document, i18n: I18nApi | undefined): void {
  const title = i18n?.getMessage('newTabTitle');
  if (title) doc.title = title;
}
