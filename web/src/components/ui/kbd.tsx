import type { ComponentProps } from 'react';

export function usesAppleKeyboard() {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

export function Kbd({ children, apple, ...props }: ComponentProps<'kbd'> & { apple?: string }) {
  return <kbd {...props}>{apple && usesAppleKeyboard() ? apple : children}</kbd>;
}
