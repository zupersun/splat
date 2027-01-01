import type { AnchorHTMLAttributes, MouseEvent } from 'react';
import { address } from '../address';

/** A link to one of our pages. A plain tap calls `onOpen`, which changes the page without loading it. Opening it in a new tab works too. */
export function PageLink({ to, onOpen, ...rest }: { to: string; onOpen(to: string): void } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const open = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(to);
  };
  return <a href={address(to)} onClick={open} {...rest} />;
}
