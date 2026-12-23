import type { LucideIcon } from 'lucide-react';
import { CustomSelect } from '@/components/ui/select-custom';
import shell from '@/components/layout/studio-shell.module.css';
import styles from './studio-composer.module.css';

interface StudioOptionProps {
  icon: LucideIcon;
  label: string;
  visibleRows?: number;
  options: (string | { value: string; label: string; description?: string; highlight?: boolean })[];
  value: string;
  onChange: (value: string) => void;
}

export function StudioOption({ icon: Icon, label, options, value, onChange, visibleRows }: StudioOptionProps) {
  return (
    <div className={styles.option} title={label}>
      <Icon size={17} />
      <CustomSelect
        ariaLabel={label}
        visibleRows={visibleRows}
        contentClassName={shell.selectMenu}
        value={value}
        placeholder={label}
        onValueChange={onChange}
        options={options.map((option) => typeof option === 'string' ? { value: option, label: option } : option)}
        disabled={!options.length}
      />
    </div>
  );
}
