"use client";

import { cn } from "cn";
import { CheckIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import { FieldError } from "@/components/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// The field and its show/hide button share one row: the button sits inside the
// input's right edge and is still 44 × 44 px. The caller's className styles the
// input; it is merged with cn() so it can replace the default height (L47).
export function PasswordField({
  label,
  error,
  hint,
  hintMet = false,
  feedback,
  feedbackId,
  className,
  ...props
}: ComponentProps<"input"> & {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  hintMet?: boolean;
  feedback?: ReactNode;
  feedbackId?: string;
}) {
  const [visible, setVisible] = useState(false);
  const hintId = `${props.id}-hint`;
  const errorId = `${props.id}-error`;
  const describedBy = [
    hint ? hintId : null,
    feedback && feedbackId ? feedbackId : null,
    error ? errorId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="grid gap-2">
      <Label htmlFor={props.id}>{label}</Label>
      <div className="relative">
        <Input
          {...props}
          type={visible ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={cn("h-11", className, "pr-14")}
        />
        <Button
          type="button"
          variant="ghost"
          className="absolute top-1 right-1 size-11 text-muted-foreground"
          aria-label={
            visible ? "Masquer le mot de passe" : "Afficher le mot de passe"
          }
          aria-pressed={visible}
          onClick={() => setVisible((value) => !value)}
        >
          {visible ? (
            <EyeOffIcon aria-hidden="true" />
          ) : (
            <EyeIcon aria-hidden="true" />
          )}
        </Button>
      </div>
      {feedback}
      {hint ? (
        <p
          id={hintId}
          className={cn(
            "flex items-center gap-1.5 text-sm",
            hintMet
              ? "text-status-success-foreground"
              : "text-muted-foreground",
          )}
        >
          {hintMet ? (
            <CheckIcon
              aria-hidden="true"
              strokeWidth={2.4}
              className="size-4 shrink-0"
            />
          ) : null}
          <span>{hint}</span>
        </p>
      ) : null}
      <FieldError id={errorId} message={error} />
    </div>
  );
}
