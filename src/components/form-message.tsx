import { cn } from "cn";

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}

export function FormError({
  message,
  className,
}: {
  message?: string;
  className?: string;
}) {
  if (!message) {
    return null;
  }
  return (
    <p
      role="alert"
      className={cn(
        "rounded-lg border border-destructive/40 p-3 text-sm text-destructive",
        className,
      )}
    >
      {message}
    </p>
  );
}
