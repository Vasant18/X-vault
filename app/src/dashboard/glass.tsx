// The controls of the dashboard: the segmented choice, the two kinds of button and the switch.
// Plain elements styled as soft glass in extra.css; every change of state is one short CSS
// transition, and nothing follows or pulls at the pointer.
import { Children, cloneElement, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Segmented } from "@/obsidianui/ui";

type SegOption<T extends string> = { id: T; label: ReactNode };

/** One choice out of a few; the highlight slides to the chosen one. `label` names the group for screen readers. */
export function Seg<T extends string>({ label, options, value, onChange, size = "md", className }: { label: string; options: readonly SegOption<T>[]; value: T; onChange: (next: T) => void; size?: "sm" | "md" | "lg"; className?: string }) {
  return <Segmented label={label} options={options} value={value} onChange={onChange} className={cn("seg-glass", `seg-${size}`, className)} />;
}

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  children?: ReactNode;
  size?: "sm" | "md";
  icon?: ReactNode;
  /** Put the look on the single child (a link) instead of a button. */
  asChild?: boolean;
  kind?: "plain" | "primary";
};

/** An action. `kind="primary"` is the main action of a place, in the accent colour. */
export function Button({ children, size = "md", icon, asChild = false, kind = "plain", className, type = "button", ...rest }: ButtonProps) {
  const classes = cn("gbtn", `gbtn-${size}`, kind === "primary" && "gbtn-primary", className);
  if (asChild) {
    const child = Children.only(children) as ReactElement<{ className?: string; children?: ReactNode }>;
    return cloneElement(child, { className: cn(classes, child.props.className) }, icon, child.props.children);
  }
  return (
    <button type={type} className={classes} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export const PrimaryButton = (props: Omit<ButtonProps, "kind">) => <Button kind="primary" {...props} />;

/** An on/off setting. `label` is read by screen readers; the visible text stands beside it in the row. */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)}>
      <span className="switch-thumb" />
    </button>
  );
}
