// The board page of the extension: wiring only (see start.ts and title.ts).
import { startBoard } from './start';
import type { ExtensionApi } from './start';
import { localiseTitle } from './title';
import type { I18nApi } from './title';

const extension = (globalThis as { chrome?: ExtensionApi & { i18n?: I18nApi } }).chrome;

localiseTitle(document, extension?.i18n);
const root = document.getElementById('board');
if (root) void startBoard(root, extension);
