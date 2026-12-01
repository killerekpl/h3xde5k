// Bundled to src/renderer/vendor/toastui-all.js (npm run build:editor)
const Editor = require('@toast-ui/editor');
require('@toast-ui/editor/dist/i18n/pl-pl');
window.ToastEditor = Editor.default || Editor;
