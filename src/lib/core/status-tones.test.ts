import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { ReservationStatus } from "@/generated/prisma/enums";
import {
  accountStateTones,
  reservationStatusTones,
  type StatusTone,
  statusToneClasses,
} from "@/lib/core/status-tones";

const tones: StatusTone[] = [
  "success",
  "danger",
  "warning",
  "information",
  "neutral",
];

const globalsCss = readFileSync(
  new URL("../../app/globals.css", import.meta.url),
  "utf8",
);

// The status tokens are declared once, in the :root block of globals.css.
function statusTokens() {
  const root = globalsCss.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? "";
  return new Map(
    [...root.matchAll(/--(status-[a-z]+(?:-[a-z]+)*):\s*(#[0-9a-f]{6});/g)].map(
      ([, name, hex]) => [name, hex],
    ),
  );
}

function luminance(hex: string) {
  const channels = [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(first: string, second: string) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort(
    (a, b) => b - a,
  );
  return (lighter + 0.05) / (darker + 0.05);
}

describe("status tones", () => {
  test("gives every reservation status its own tone", () => {
    expect(reservationStatusTones).toEqual({
      RESERVED: "information",
      CHECKED_OUT: "warning",
      RETURNED: "success",
      CANCELLED: "neutral",
    });
    expect(Object.keys(reservationStatusTones).sort()).toEqual(
      Object.values(ReservationStatus).sort(),
    );
    expect(new Set(Object.values(reservationStatusTones)).size).toBe(
      Object.values(ReservationStatus).length,
    );
  });

  test("gives every account state its own tone", () => {
    expect(accountStateTones).toEqual({
      active: "success",
      waiting: "warning",
      deactivated: "neutral",
    });
    expect(new Set(Object.values(accountStateTones)).size).toBe(
      Object.keys(accountStateTones).length,
    );
  });

  test("every tone reads the theme tokens, never a colour", () => {
    expect(Object.keys(statusToneClasses).sort()).toEqual([...tones].sort());
    for (const tone of tones) {
      const classes = statusToneClasses[tone];
      expect(classes).toContain(`bg-status-${tone}`);
      expect(classes).toContain(`text-status-${tone}-foreground`);
      expect(classes).toContain(`border-status-${tone}-border`);
      expect(classes).not.toMatch(/#[0-9a-f]{3,8}|(?:rgb|hsl)\(/i);
    }
  });

  test("every tone keeps at least 4.5:1 between its text and background", () => {
    const tokens = statusTokens();
    const expected = tones.flatMap((tone) => [
      `status-${tone}`,
      `status-${tone}-foreground`,
      `status-${tone}-border`,
    ]);
    expect([...tokens.keys()].sort()).toEqual(expected.sort());

    for (const tone of tones) {
      const background = tokens.get(`status-${tone}`);
      const foreground = tokens.get(`status-${tone}-foreground`);
      expect(background, `status-${tone} background`).toBeDefined();
      expect(foreground, `status-${tone} foreground`).toBeDefined();
      expect(
        contrast(background ?? "", foreground ?? ""),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
