import { useEffect, useLayoutEffect, useRef } from 'react';
import { inTelegram, tg } from '../telegram';
import { LoadingSpinner } from './ScreenStates';

type MainButtonProps = {
  text: string;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  loadingText?: string;
};

export function MainButton({ text, onClick, disabled = false, loading = false, loadingText = 'Загрузка…' }: MainButtonProps) {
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
      {loading && <LoadingSpinner small />}
      <span>{loading ? loadingText : text}</span>
    </button>
  );
}
