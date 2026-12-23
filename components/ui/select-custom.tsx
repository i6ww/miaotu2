import * as React from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import styles from './select-custom.module.css';

interface SelectOption {
  value: string;
  label: string;
  description?: string;
  highlight?: boolean;
  icon?: React.ReactNode;
}

interface CustomSelectProps {
  ariaLabel?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  contentClassName?: string;
  visibleRows?: number;
  disabled?: boolean;
}

export function CustomSelect({
  value,
  onValueChange,
  options,
  placeholder = 'Select an option',
  className,
  contentClassName,
  visibleRows,
  disabled = false,
  ariaLabel,
}: CustomSelectProps) {
  const selectedOption = options.find((opt) => opt.value === value);

  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectPrimitive.Trigger
        aria-label={ariaLabel}
        className={cn(
          "flex items-center justify-between w-full px-3 py-2 text-sm bg-card/60 border rounded-lg transition-all outline-none focus:ring-2 focus:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50",
          selectedOption?.highlight 
            ? "border-sky-500/50 hover:border-sky-500/70 shadow-[0_0_10px_rgba(14,165,233,0.1)]" 
            : "border-border/70 hover:border-border hover:bg-card/80",
          className
        )}
      >
        <SelectPrimitive.Value placeholder={placeholder}>
          {selectedOption && (
            <div className="flex flex-col items-start text-left leading-tight">
              <span className={cn("font-medium block truncate", selectedOption.highlight && "text-sky-400")}>
                {selectedOption.label}
              </span>
            </div>
          )}
        </SelectPrimitive.Value>
        <SelectPrimitive.Icon>
          <ChevronDown className="w-4 h-4 opacity-50" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          className={cn(
            "relative z-50 w-[var(--radix-select-trigger-width)] min-w-[8rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-border/70 bg-card/95 text-foreground shadow-xl backdrop-blur-md animate-in fade-in-0 zoom-in-95",
            contentClassName,
            visibleRows && styles.modelMenu
          )}
          position="popper"
          sideOffset={5}
          collisionPadding={visibleRows ? 8 : 0}
        >
          <SelectPrimitive.Viewport
            className={cn('p-1', visibleRows && styles.scrollable)}
            style={visibleRows ? { '--visible-rows': visibleRows } as React.CSSProperties : undefined}
          >
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                title={visibleRows ? [option.label, option.description].filter(Boolean).join('\n') : undefined}
                className={cn(
                  "relative flex w-full min-w-0 cursor-default select-none flex-col rounded-md py-2 pl-3 pr-9 text-sm outline-none transition-colors data-[highlighted]:bg-[#14283b] data-[highlighted]:text-[#f4f7fb] data-[state=checked]:bg-[#0e3449] data-[state=checked]:text-[#55d2ff] data-[state=checked]:data-[highlighted]:bg-[#12435b] data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
                  option.highlight && "bg-sky-500/5 data-[highlighted]:bg-[#0c3850]"
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {option.highlight && <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                  <span className={cn("min-w-0 whitespace-normal break-words font-medium leading-snug", option.highlight && "text-sky-400")}>
                    {option.label}
                  </span>
                </div>
                
                {option.description && (
                  <span className="mt-1 block max-w-full whitespace-normal break-words text-xs leading-relaxed text-[#aab8c8]">
                    {option.description}
                  </span>
                )}

                <span className="absolute right-2 top-2.5 flex h-3.5 w-3.5 items-center justify-center">
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-4 w-4 text-sky-400" />
                  </SelectPrimitive.ItemIndicator>
                </span>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
