import { cn } from "@/lib/utils";
import { Dropdown } from "@/components/ui/Dropdown";
import { ACCOUNT_OPTIONS } from "./data";

/** Small "All ▾" account picker (Figma). */
export function AccountSelect({
  id,
  value,
  onChange,
  options = ACCOUNT_OPTIONS,
  label = "Account",
  className,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  options?: { value: string; label: string }[];
  /** Accessible name. */
  label?: string;
  className?: string;
}) {
  return (
    <Dropdown
      id={id}
      value={value}
      onChange={onChange}
      options={options}
      label={label}
      className={cn("h-[28px] w-[110px]", className)}
      buttonClassName="border-[0.57px] border-white/[0.13] bg-white/[0.06] pl-[10px] pr-[8px] text-[11px] hover:border-gold-accent/50"
      chevronClassName="h-[13px] w-[13px] text-white/50"
    />
  );
}
