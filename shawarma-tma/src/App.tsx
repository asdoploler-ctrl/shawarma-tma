import { useEffect } from 'react';
import { inTelegram, tg } from './telegram';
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
  return (
    <main className="app">
      <h1>Шаверма</h1>
      <MainActionButton />
    </main>
  );
}

export default App;