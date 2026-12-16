import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { inTelegram, tg } from './telegram';
import './index.css';

async function start() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('eruda')) {
    const { default: eruda } = await import('eruda');
    eruda.init();
  }

  if (import.meta.env.DEV && !inTelegram) {
    const { setupMock } = await import('./dev/mock');
    setupMock();
    const theme = new URLSearchParams(window.location.search).get('theme');
    if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme;
  }

  tg.ready();
  tg.expand();

  const root = document.getElementById('root');

  if (!root) {
    throw new Error('Не найден элемент #root в index.html');
  }

  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

start();
