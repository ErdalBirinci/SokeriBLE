import '@fontsource-variable/inter';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import './styles.css';

import { ReaderApp } from './app.ts';
import { isWebBluetoothSupported } from './lib/bluetooth.ts';

// Loaded before the reader mounts, so the URL can open straight into the demo.

const root = document.getElementById('app-root');
const toolbar = document.getElementById('reader-toolbar');

if (root && toolbar) {
  const app = new ReaderApp(root, toolbar);
  app.start();

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-connect]')) {
    button.addEventListener('click', () => {
      // Request the device synchronously so the click still counts as the user
      // gesture Web Bluetooth requires, then bring the reader into view.
      void app.connect();
      document.getElementById('reader')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-demo]')) {
    button.addEventListener('click', () => app.loadDemo(true));
  }

  // A shareable, device-free look at the reader: /?demo=1
  if (new URLSearchParams(window.location.search).get('demo') === '1') {
    app.loadDemo(true);
  }

  const note = document.getElementById('browser-note');
  if (note && !isWebBluetoothSupported()) {
    note.textContent = window.isSecureContext
      ? 'Web Bluetooth is not available in this browser. Use Chrome or Edge on desktop, or Chrome on Android — or explore the interface with sample data first.'
      : 'Bluetooth needs a secure context. Open this page over HTTPS (GitHub Pages provides it) or on localhost. Sample data works either way.';
  }
}

const header = document.getElementById('site-header');
if (header) {
  const onScroll = (): void => {
    header.classList.toggle('is-stuck', window.scrollY > 8);
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
}

// The meter is the network here: the page should not need one. Registration is
// best-effort, because a failure costs nothing.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
