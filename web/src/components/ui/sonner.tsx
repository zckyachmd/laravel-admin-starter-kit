import { Toaster as Sonner, type ToasterProps } from 'sonner';

export function Toaster(props: ToasterProps) {
  return <Sonner position="top-right" closeButton
    style={{ '--normal-bg': 'var(--panel)', '--normal-text': 'var(--text)', '--normal-border': 'var(--line)' } as ToasterProps['style']} {...props}/>;
}
