import { useEffect, useLayoutEffect, useRef } from 'react';
import { inTelegram, tg } from '../telegram';
import { LoadingSpinner } from './ScreenStates';

type MainButtonProps = {
  text: string;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  loadingText?: string;
  kind?: 'action' | 'cart';
};

export function MainButton({ text, onClick, disabled = false, loading = false, loadingText = 'Загрузка…', kind = 'action' }: MainButtonProps) {
  const callback = useRef(onClick);

  useLayoutEffect(() => {
    callback.current = onClick;
  }, [onClick]);

  useEffect(() => {
    if (!inTelegram) return;
    const button = tg.MainButton;
    const handler = () => callback.current();
    button.onClick(handler);
    return () => {
      button.offClick(handler);
      button.hide();
    };
  }, []);

  useEffect(() => {
    if (!inTelegram) return;
    tg.MainButton.setParams({ text: loading ? loadingText : text, is_visible: true, is_active: !disabled && !loading });
    if (loading) tg.MainButton.showProgress();
    else tg.MainButton.hideProgress();
  }, [text, disabled, loading, loadingText]);

  if (inTelegram) return null;
  return (
    <button className="main-button" type="button" onClick={onClick} disabled={disabled || loading} aria-busy={loading}>
      {kind === 'cart' && <svg className="main-button-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 8.5h14l1 12H4l1-12Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><path d="M8.5 9V6a3.5 3.5 0 0 1 7 0v3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>}
      {loading && <LoadingSpinner small />}
      <span>{loading ? loadingText : text}</span>
      {kind === 'cart' && <svg className="main-button-chevron" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
    </button>
  );
}
