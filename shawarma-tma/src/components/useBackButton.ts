import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { hapticSelection, inTelegram, tg } from '../telegram';

export function useBackButton(enabled = true) {
  const navigate = useNavigate();

  useEffect(() => {
    if (!enabled || !inTelegram) return;
    const back = () => { hapticSelection(); navigate(-1); };
    tg.BackButton.show();
    tg.BackButton.onClick(back);
    return () => {
      tg.BackButton.offClick(back);
      tg.BackButton.hide();
    };
  }, [enabled, navigate]);
}
