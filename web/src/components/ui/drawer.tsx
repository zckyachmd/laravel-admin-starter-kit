import type { ComponentProps } from 'react';
import { Drawer as DrawerPrimitive } from 'vaul';
import { cn } from '@/lib/utils';
import './drawer.css';

// shadcn/ui Radix Drawer composition, styled with the project's local tokens.
export function Drawer(props: ComponentProps<typeof DrawerPrimitive.Root>) {
  return <DrawerPrimitive.Root data-slot="drawer" {...props} />;
}

export function DrawerClose(props: ComponentProps<typeof DrawerPrimitive.Close>) {
  return <DrawerPrimitive.Close data-slot="drawer-close" {...props} />;
}

type DrawerContentProps = ComponentProps<typeof DrawerPrimitive.Content> & {
  appearance?: 'edge' | 'floating';
};

export function DrawerContent({ appearance = 'edge', className, children, ...props }: DrawerContentProps) {
  return <DrawerPrimitive.Portal data-slot="drawer-portal">
    <DrawerPrimitive.Overlay data-slot="drawer-overlay" className="ui-drawer-overlay" />
    <DrawerPrimitive.Content data-slot="drawer-content" data-overlay-open="" data-drawer-appearance={appearance}
      className={cn('ui-drawer-content', className)} {...props}>
      {children}
    </DrawerPrimitive.Content>
  </DrawerPrimitive.Portal>;
}

export function DrawerHeader({ className, ...props }: ComponentProps<'header'>) {
  return <header data-slot="drawer-header" className={cn('ui-drawer-header', className)} {...props} />;
}

export function DrawerTitle({ className, ...props }: ComponentProps<typeof DrawerPrimitive.Title>) {
  return <DrawerPrimitive.Title data-slot="drawer-title" className={cn('ui-drawer-title', className)} {...props} />;
}
