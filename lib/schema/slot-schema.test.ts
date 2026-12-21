import { zodResolver } from "@hookform/resolvers/zod";
import { describe, expect, test } from "vitest";

import {
  SlotFormSchema,
  slotFormSchema,
  updateSlotSchema,
} from "./slot-schema";

const day = new Date(2099, 5, 12);
const valid = {
  startDate: day,
  startTime: "16:00",
  endDate: day,
  endTime: "18:00",
};

describe("slotFormSchema", () => {
  // like react-hook-form in EditSlotDialog (components/poll/PollSettingsDialog.tsx)
  const validate = (data: object) =>
    zodResolver(slotFormSchema)({ ...valid, ...data } as SlotFormSchema, null, {
      fields: {},
      shouldUseNativeValidation: false,
    });

  test("a slot ending after its start is accepted", async () => {
    expect(await validate({})).toEqual({ values: valid, errors: {} });
    expect(
      (await validate({ endDate: new Date(2099, 5, 13), endTime: "01:00" }))
        .errors,
    ).toEqual({});
  });

  test("the end before the start: a custom error with its message, on endTime", async () => {
    for (const endTime of ["16:00", "15:59"])
      // the dialog shows the message of the errors of type "custom" only
      expect((await validate({ endTime })).errors).toEqual({
        endTime: expect.objectContaining({
          type: "custom",
          message: "La fin du créneau doit être après son début",
        }),
      });
  });

  test("an invalid date or time is another error, on its field", async () => {
    for (const [field, value] of [
      ["startDate", undefined],
      ["startDate", "2099-06-12"],
      ["startTime", ""],
      ["endDate", null],
      ["endTime", "9:00"],
    ] as const)
      expect((await validate({ [field]: value })).errors).toEqual({
        [field]: expect.objectContaining({
          type: expect.not.stringMatching("custom"),
        }),
      });
  });
});

describe("updateSlotSchema", () => {
  const slot = { slotId: "slot", startDate: day, endDate: day };

  test("dates or their serialization are accepted", () => {
    expect(
      updateSlotSchema.safeParse({ ...slot, startDate: day.toISOString() })
        .data,
    ).toEqual(slot);
  });

  test("a missing or invalid date is refused", () => {
    for (const startDate of [undefined, "", "not a date", new Date(NaN)])
      expect(updateSlotSchema.safeParse({ ...slot, startDate }).success).toBe(
        false,
      );
    expect(updateSlotSchema.safeParse({ ...slot, slotId: 1 }).success).toBe(
      false,
    );
  });
});
