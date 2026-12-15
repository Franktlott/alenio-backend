import { expect, test } from "bun:test";
import { countFields, dayLabel, initials, submissionCounts } from "./form-library-stats";

const now = new Date(2026, 11, 12, 15, 0, 0);
const at = (day, hour = 9) => new Date(2026, 11, day, hour, 0, 0).toISOString();

test("counts fields across sections", () => {
  expect(countFields({ title: "", description: "", sections: [{ fields: [1, 2] }, { fields: [] }, { fields: [3] }] })).toBe(3);
});

test("labels today and yesterday, otherwise a date", () => {
  expect(dayLabel(at(12), now)).toBe("Today");
  expect(dayLabel(at(11, 23), now)).toBe("Yesterday");
  expect(dayLabel(at(1), now)).not.toBe("Today");
});

test("counts submissions for today, the last 7 days, and all time", () => {
  const responses = [at(12), at(12, 1), at(8), at(6), at(5), at(1)].map((submittedAt) => ({ submittedAt }));
  expect(submissionCounts(responses, now)).toEqual({ today: 2, week: 4, total: 6 });
  expect(submissionCounts([], now)).toEqual({ today: 0, week: 0, total: 0 });
});

test("builds avatar initials", () => {
  expect(initials("Jayy Smith")).toBe("JS");
  expect(initials("Vera")).toBe("VE");
  expect(initials("Mary Jane Watson")).toBe("MW");
  expect(initials(null)).toBe("?");
});
