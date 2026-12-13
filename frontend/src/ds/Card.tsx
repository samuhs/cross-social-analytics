import type { HTMLAttributes, ReactNode } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  padded?: boolean;
  children: ReactNode;
}

function CardRoot({
  interactive = false,
  padded = false,
  className = "",
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={`ds-card ${interactive ? "ds-card-interactive" : ""} ${padded ? "p-4 sm:p-5" : ""} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}

function CardHeader({
  className = "",
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-5 ${className}`.trim()}
      style={{ borderColor: "var(--line)" }}
      {...rest}
    >
      {children}
    </div>
  );
}

function CardBody({
  className = "",
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div className={`p-4 sm:p-5 ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
}

function CardFooter({
  className = "",
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-5 ${className}`.trim()}
      style={{ borderColor: "var(--line)" }}
      {...rest}
    >
      {children}
    </div>
  );
}

export const Card = Object.assign(CardRoot, {
  Header: CardHeader,
  Body: CardBody,
  Footer: CardFooter,
});
