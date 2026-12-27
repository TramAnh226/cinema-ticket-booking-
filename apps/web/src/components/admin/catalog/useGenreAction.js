import { useEffect, useEffectEvent } from 'react';
import { useFetcher } from 'react-router';

export function useGenreAction(onResult) {
  const { submit, data, state } = useFetcher();
  const handleResult = useEffectEvent(onResult);
  useEffect(() => {
    if (state === 'idle' && data) handleResult(data);
  }, [state, data]);

  return {
    isPending: state !== 'idle',
    error: state === 'idle' ? data?.error : null,
    send: (method, payload) => submit(payload, { method, encType: 'application/json' }),
  };
}
