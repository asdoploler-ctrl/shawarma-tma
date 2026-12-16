import { hapticSelection } from '../telegram';

export function LoadingSpinner({ small = false }: { small?: boolean }) {
  return <span className={`loading-spinner${small ? ' loading-spinner-small' : ''}`} aria-hidden="true" />;
}

export function LoadingState({ text = 'Загрузка…' }: { text?: string }) {
  return (
    <div className="screen-state screen-state-loading" role="status" aria-live="polite" aria-busy="true">
      <LoadingSpinner />
      <span>{text}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <section className="screen-state screen-state-error" role="alert">
      <p>{message}</p>
      <button className="secondary-button" type="button" onClick={() => { hapticSelection(); onRetry(); }}>Попробовать ещё раз</button>
    </section>
  );
}
