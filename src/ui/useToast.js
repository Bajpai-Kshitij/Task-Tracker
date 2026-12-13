import { useEffect, useState } from 'react';

/** A message that clears itself after `ms`. */
export function useToast(ms = 4000) {
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!msg) return undefined;
    const t = setTimeout(() => setMsg(''), ms);
    return () => clearTimeout(t);
  }, [msg, ms]);
  return [msg, setMsg];
}
