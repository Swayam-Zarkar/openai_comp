import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border border-transparent px-2.5 py-0.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&>svg]:pointer-events-none [&>svg]:h-3 [&>svg]:w-3',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground',
        emerald: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
        secondary: 'border-border bg-secondary text-secondary-foreground',
        outline: 'border-border bg-transparent text-foreground',
        muted: 'border-border bg-pitch-900 text-muted-foreground',
        gold: 'border-gold/40 bg-gold/15 text-gold',
        cyan: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-300',
        blue: 'border-sky-400/40 bg-sky-500/15 text-sky-300',
        amber: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
        destructive: 'border-destructive/45 bg-destructive/20 text-[#FCA5A5]',
        live: 'border-live/45 bg-live/15 text-[#FF6B63]',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

function Badge({ className, variant = 'default', render, ...props }) {
  return useRender({
    defaultTagName: 'span',
    props: mergeProps(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: 'badge',
      variant,
    },
  });
}

export { Badge, badgeVariants };
