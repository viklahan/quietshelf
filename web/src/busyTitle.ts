// The browser tab says what is happening, for a writer who went elsewhere.
const usual = typeof document === 'undefined' ? '' : document.title;
const running = new Map<symbol, string>();

function show(): void {
  const labels = [...running.values()];
  document.title = labels.length ? `${labels[labels.length - 1]} · Quiet Shelf` : usual;
}

/** Is a long job running that a reload would throw away? */
export function isBusy(): boolean {
  return running.size > 0;
}

/** Call when a long job starts; call what it returns when the job ends. A result
 *  stays in the title only for someone looking at another tab, until they return. */
export function busyTitle(label: string): (result?: string) => void {
  const id = Symbol(label);
  running.set(id, label);
  show();
  return (result) => {
    if (!running.delete(id)) return;
    show();
    if (!result || !document.hidden) return;
    document.title = `${result} · Quiet Shelf`;
    const back = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', back);
      show();
    };
    document.addEventListener('visibilitychange', back);
  };
}
