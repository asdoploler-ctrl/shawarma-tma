export function LoadingState({ text = 'Загрузка…' }: { text?: string }) {
  return <p className="screen-state" role="status">{text}</p>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <section className="screen-state" role="alert">
      <p>{message}</p>
      <button className="secondary-button" type="button" onClick={onRetry}>Повторить</button>
    </section>
  );
}
