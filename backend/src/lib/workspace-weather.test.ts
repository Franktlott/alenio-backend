import { describe, expect, test } from "bun:test";
import { clockLabel, dayLabel, hourLabel, weatherIconFor, weatherTip } from "./workspace-weather";

const hour = (over: Partial<Parameters<typeof weatherTip>[0]["hours"][number]> = {}) => ({
  label: "Now",
  tempF: 70,
  icon: "sun" as const,
  precipChance: 0,
  gustMph: 5,
  ...over,
});

describe("workspace weather", () => {
  test("formats hour labels", () => {
    expect(hourLabel("2026-12-11T00:00")).toBe("12 AM");
    expect(hourLabel("2026-12-11T15:00")).toBe("3 PM");
  });

  test("maps codes to icons", () => {
    expect(weatherIconFor(0)).toBe("sun");
    expect(weatherIconFor(61)).toBe("rain");
    expect(weatherIconFor(73)).toBe("snow");
    expect(weatherIconFor(96)).toBe("storm");
    expect(weatherIconFor(0, false)).toBe("moon");
    expect(weatherIconFor(2, false)).toBe("partlyNight");
  });

  test("calm weather has no tip", () => {
    expect(weatherTip({ hours: [hour(), hour({ label: "1 PM" })], highF: 75, lowF: 60 })).toBeNull();
  });

  test("rain tip names the first rainy hour", () => {
    const tip = weatherTip({
      hours: [hour(), hour({ label: "3 PM", icon: "rain", precipChance: 80 })],
      highF: 70,
      lowF: 60,
    });
    expect(tip?.kind).toBe("rain");
    expect(tip?.text).toContain("from 3 PM");
  });

  test("storms outrank rain and heat triggers on high", () => {
    const storm = weatherTip({
      hours: [hour({ icon: "rain", precipChance: 90 }), hour({ label: "4 PM", icon: "storm", precipChance: 60 })],
      highF: 95,
      lowF: 70,
    });
    expect(storm?.kind).toBe("storm");
    expect(weatherTip({ hours: [hour()], highF: 93, lowF: 70 })?.kind).toBe("heat");
    expect(weatherTip({ hours: [hour()], highF: 40, lowF: 20 })?.kind).toBe("cold");
  });
});

describe("weather labels", () => {
  test("day and clock labels", () => {
    expect(dayLabel("2026-12-11", 0)).toBe("Today");
    expect(dayLabel("2026-12-12", 1)).toBe("Sat");
    expect(clockLabel("2026-12-11T06:42")).toBe("6:42 AM");
    expect(clockLabel("2026-12-11T17:05")).toBe("5:05 PM");
    expect(clockLabel(undefined)).toBeNull();
  });
});
