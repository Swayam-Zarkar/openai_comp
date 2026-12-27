import * as React from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const Sheet = DialogPrimitive.Root;
const SheetTrigger = DialogPrimitive.Trigger;
const SheetClose = DialogPrimitive.Close;
const SheetPortal = DialogPrimitive.Portal;

const SheetBackdrop = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Backdrop
    ref={ref}
    data-slot="sheet-overlay"
    className={cn(
      'fixed inset-0 z-50 bg-black/70 backdrop-blur-sm animate-backdrop-in',
      className
    )}
    {...props}
  />
));
SheetBackdrop.displayName = 'SheetBackdrop';

const SheetContent = React.forwardRef(
  ({ side = 'bottom', className, children, showClose = true, ...props }, ref) => (
    <SheetPortal>
      <SheetBackdrop />
      <DialogPrimitive.Popup
        ref={ref}
        data-slot="sheet-content"
        className={cn(
          'fixed z-50 flex flex-col border-border bg-card text-card-foreground shadow-2xl shadow-black/60 outline-none',
          side === 'bottom' &&
            'inset-x-0 bottom-0 max-h-[85vh] rounded-t-2xl border-t animate-sheet-in-bottom',
          side === 'right' &&
            'inset-y-0 right-0 h-full w-full max-w-sm border-l animate-sheet-in-right',
          className
        )}
        {...props}
      >
        {side === 'bottom' ? (
          <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />
        ) : null}
        {children}
        {showClose ? (
          <DialogPrimitive.Close
            aria-label="Close"
            className="absolute right-3.5 top-3.5 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-secondary text-muted-foreground transition hover:border-primary/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
          </DialogPrimitive.Close>
        ) : null}
      </DialogPrimitive.Popup>
    </SheetPortal>
  )
);
SheetContent.displayName = 'SheetContent';

const SheetHeader = ({ className, ...props }) => (
  <div
    data-slot="sheet-header"
    className={cn('flex flex-col space-y-1 px-4 pt-3 pb-2 text-left', className)}
    {...props}
  />
);

const SheetTitle = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    data-slot="sheet-title"
    className={cn('text-base font-bold text-foreground', className)}
    {...props}
  />
));
SheetTitle.displayName = 'SheetTitle';

const SheetDescription = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    data-slot="sheet-description"
    className={cn('text-xs text-muted-foreground', className)}
    {...props}
  />
));
SheetDescription.displayName = 'SheetDescription';

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetPortal,
  SheetBackdrop,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
};
