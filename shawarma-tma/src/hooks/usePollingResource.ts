import { useCallback, useEffect, useRef, useState } from 'react';

type ResourceState<T> = {
  key: string;
  data: T | null;
  error: string;
  loaded: boolean;
};

export function usePollingResource<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
  intervalMs?: number,
  shouldStop?: (data: T) => boolean,
) {
  const [state, setState] = useState<ResourceState<T>>({ key: '', data: null, error: '', loaded: false });
  const [retryVersion, setRetryVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const lastData = useRef<{ key: string; data: T } | null>(null);
  const reload = useCallback(() => {
    setRefreshing(true);
    setRetryVersion((version) => version + 1);
  }, []);
  const isCurrent = state.key === key;

  useEffect(() => {
    let active = true;
    let requestVersion = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    let controller: AbortController | undefined;
    let requestRunning = false;

    function stopTimer() {
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    }

    function startTimer(data?: T) {
      if (intervalMs === undefined || intervalMs <= 0 || (data !== undefined && shouldStop?.(data))) {
        stopTimer();
        return;
      }
      if (timer === undefined) timer = setInterval(() => { void refresh(); }, intervalMs);
    }

    async function refresh(force = false) {
      if (!active || document.visibilityState !== 'visible') return;
      if (requestRunning && !force) return;
      if (requestRunning) controller?.abort();
      const currentRequest = ++requestVersion;
      const currentController = new AbortController();
      controller = currentController;
      requestRunning = true;

      try {
        const data = await load(currentController.signal);
        if (!active || currentRequest !== requestVersion || currentController.signal.aborted) return;
        lastData.current = { key, data };
        setState({ key, data, error: '', loaded: true });
        startTimer(data);
      } catch (reason) {
        if (!active || currentRequest !== requestVersion || currentController.signal.aborted) return;
        const message = reason instanceof Error && reason.message ? reason.message : 'Не удалось загрузить данные';
        const previousData = lastData.current?.key === key ? lastData.current.data : undefined;
        setState((previous) => ({
          key,
          data: previous.key === key ? previous.data : previousData ?? null,
          error: message,
          loaded: true,
        }));
        startTimer(previousData);
      } finally {
        if (active && currentRequest === requestVersion) {
          requestRunning = false;
          controller = undefined;
          setRefreshing(false);
        }
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') {
        const previousData = lastData.current?.key === key ? lastData.current.data : undefined;
        if (previousData !== undefined && shouldStop?.(previousData)) return;
        void refresh(true);
      } else {
        stopTimer();
        requestVersion += 1;
        controller?.abort();
        controller = undefined;
        requestRunning = false;
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    const previousData = lastData.current?.key === key ? lastData.current.data : undefined;
    startTimer(previousData);
    void refresh();

    return () => {
      active = false;
      stopTimer();
      requestVersion += 1;
      controller?.abort();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [key, load, intervalMs, shouldStop, retryVersion]);

  return {
    data: isCurrent ? state.data : null,
    error: isCurrent ? state.error : '',
    loading: !isCurrent || !state.loaded,
    refreshing,
    reload,
  };
}
