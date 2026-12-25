/** Settles once the page is in view. */
export async function inView(): Promise<void> {
  if (!document.hidden) return;
  await new Promise<void>((resolve) => {
    const onChange = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', onChange);
      resolve();
    };
    document.addEventListener('visibilitychange', onChange);
  });
}
