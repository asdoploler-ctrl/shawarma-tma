import { useEffect, useState } from 'react';
import { inTelegram, tg } from './telegram';
import { api, ApiError, type ApiUser } from './api';
import './App.css';

function handleButtonClick() {
  console.log('Нажата кнопка «Оформить заказ»');
}

function MainActionButton() {
  useEffect(() => {
    if (!inTelegram) return;

    const button = tg.MainButton;
    button.setText('Оформить заказ');
    button.onClick(handleButtonClick);
    button.show();

    return () => {
      button.offClick(handleButtonClick);
      button.hide();
    };
  }, []);

  if (inTelegram) return null;

  return (
    <button
      className="main-action-button"
      type="button"
      onClick={handleButtonClick}
    >
      Оформить заказ
    </button>
  );
}

function App() {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [authError, setAuthError] = useState('');
  const [isOperatorPage, setIsOperatorPage] = useState(window.location.pathname.startsWith('/admin'));

  useEffect(() => {
    let active = true;
    api<{ user: ApiUser }>('/api/me')
      .then(({ user: currentUser }) => {
        if (!active) return;
        setUser(currentUser);
        if (!currentUser.isAdmin && window.location.pathname.startsWith('/admin')) {
          window.history.replaceState(null, '', '/');
          setIsOperatorPage(false);
        }
      })
      .catch((error: unknown) => {
        if (active) setAuthError(error instanceof ApiError ? error.message : 'Не удалось связаться с сервером');
      });
    const onPopState = () => setIsOperatorPage(window.location.pathname.startsWith('/admin'));
    window.addEventListener('popstate', onPopState);
    return () => { active = false; window.removeEventListener('popstate', onPopState); };
  }, []);

  function openOperator() {
    window.history.pushState(null, '', '/admin');
    setIsOperatorPage(true);
  }

  return (
    <main className="app">
      {user?.isAdmin && (
        <nav className="app-tabs" aria-label="Разделы приложения">
          <button type="button" onClick={() => { window.history.pushState(null, '', '/'); setIsOperatorPage(false); }}>Меню</button>
          <button type="button" onClick={openOperator}>Оператор</button>
        </nav>
      )}
      {isOperatorPage && user?.isAdmin ? (
        <><h1>Оператор</h1><p>Панель оператора будет добавлена на следующем этапе.</p></>
      ) : (
        <><h1>Шаверма</h1><MainActionButton /></>
      )}
      {authError && <p role="alert" className="auth-error">{authError}</p>}
    </main>
  );
}

export default App;
