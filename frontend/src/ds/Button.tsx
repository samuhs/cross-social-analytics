import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "md" | "sm";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  children?: ReactNode;
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  children,
  className = "",
  style,
  type = "button",
  ...rest
}: ButtonProps) {
  const baseClass =
    size === "md"
      ? "ds-btn inline-flex items-center justify-center gap-2 px-3.5 text-[14px] font-medium whitespace-nowrap cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
      : "inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-[var(--r-sm)] px-2.5 text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-45";

  const variantStyle =
    variant === "primary"
      ? {
          backgroundColor: "var(--accent)",
          color: "var(--accent-ink)",
          border: "1px solid transparent",
        }
      : variant === "secondary"
        ? {
            backgroundColor: "var(--surface)",
            color: "var(--ink)",
            border: "1px solid var(--line-strong)",
          }
        : {
            backgroundColor: "transparent",
            color: "var(--muted)",
            border: "1px solid transparent",
          };

  const hoverClass =
    variant === "primary"
      ? "hover:brightness-95"
      : variant === "secondary"
        ? "hover:bg-[var(--surface-2)]"
        : "hover:bg-[var(--surface-2)] hover:text-[var(--ink)]";

  return (
    <button
      type={type}
      className={`${baseClass} ${hoverClass} ${className}`.trim()}
      style={{ ...variantStyle, ...style }}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
