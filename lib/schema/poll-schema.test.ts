import { describe, expect, expectTypeOf, test } from "vitest";
import { z } from "zod";

import {
  POLL_SLOTS_MAX_COUNT,
  createPollSchema,
  pollFormSchema,
  pollSettingsSchema,
  updatePollSchema,
} from "./poll-schema";

const valid = {
  type: 2,
  title: "Foot",
  timeBeforeAllowedType: 2,
  msBeforeAllowed: 3 * 60 * 60 * 1000,
  slots: [
    {
      startDate: new Date("2099-06-12T16:00:00Z"),
      endDate: new Date("2099-06-12T18:00:00Z"),
      maxParticipants: 10,
    },
  ],
};
const parse = (data: object) =>
  createPollSchema.safeParse({ ...valid, ...data }).success;

describe("createPollSchema", () => {
  test("what the creation form sends is accepted", () => {
    expect(parse({})).toBe(true);
    // dates serialized as strings
    expect(
      parse({
        slots: [
          {
            startDate: "2099-06-12T16:00:00Z",
            endDate: "2099-06-12T18:00:00Z",
            maxParticipants: 1,
          },
        ],
      }),
    ).toBe(true);
  });

  test("what the form can't send is refused", () => {
    expect(parse({ title: "" })).toBe(false);
    expect(parse({ msBeforeAllowed: -1 })).toBe(false);
    expect(parse({ msBeforeAllowed: 1.5 })).toBe(false);
    expect(parse({ timeBeforeAllowedType: 3 })).toBe(false);
    expect(parse({ slots: [] })).toBe(false);
    expect(
      parse({
        slots: [
          {
            startDate: "not a date",
            endDate: "2099-06-12",
            maxParticipants: 1,
          },
        ],
      }),
    ).toBe(false);
    // null or a number would become a 1970 date
    for (const date of [null, 0, true])
      expect(
        parse({
          slots: [
            { startDate: date, endDate: "2099-06-12", maxParticipants: 1 },
          ],
        }),
      ).toBe(false);
  });
});

describe("email of a poll (optional)", () => {
  test("missing, empty or valid", () => {
    for (const email of [undefined, "", "lily@example.com", "a.b+c@d-e.fr"])
      expect(parse({ email }), String(email)).toBe(true);
  });

  test("refused otherwise", () => {
    for (const email of [
      "lily",
      "lily@example",
      " lily@example.com",
      "a..b@example.com",
      null,
    ])
      expect(parse({ email }), String(email)).toBe(false);
  });
});

describe("numbers of createPollSchema", () => {
  test("only finite integers in their range", () => {
    for (const value of [NaN, Infinity, -1, 1.5, 2147483648, "1", null])
      expect(parse({ msBeforeAllowed: value }), String(value)).toBe(false);
    expect(parse({ msBeforeAllowed: 2147483647 })).toBe(true);

    for (const maxParticipants of [NaN, Infinity, 0, -1, 1.5, "10", undefined])
      expect(
        parse({ slots: [{ ...valid.slots[0], maxParticipants }] }),
        String(maxParticipants),
      ).toBe(false);
  });
});

describe("pollFormSchema", () => {
  const formSlot = {
    startDate: new Date("2099-06-12"),
    startTime: "16:00",
    endDate: new Date("2099-06-12"),
    endTime: "18:00",
    maxParticipants: 10,
  };
  const form = (data: object) =>
    pollFormSchema.safeParse({
      type: "2",
      title: "Foot",
      description: "",
      email: "",
      password: "",
      timeBeforeAllowedType: "2",
      hoursBeforeAllowed: 1,
      slots: [formSlot],
      ...data,
    });

  test("a filled form is accepted, the number inputs give strings", () => {
    expect(form({}).success).toBe(true);
    expect(form({ hoursBeforeAllowed: "3" }).data?.hoursBeforeAllowed).toBe(
      "3",
    );
    expect(form({ hoursBeforeAllowed: undefined }).success).toBe(true);
    expect(
      form({ slots: [{ ...formSlot, maxParticipants: "12" }] }).data?.slots[0]
        .maxParticipants,
    ).toBe(12);
  });

  test("an invalid field is refused, with its path", () => {
    for (const [data, path] of [
      [{ title: "" }, ["title"]],
      [{ email: "lily" }, ["email"]],
      [{ type: "3" }, ["type"]],
      [{ hoursBeforeAllowed: "" }, ["hoursBeforeAllowed"]],
      [{ hoursBeforeAllowed: "1.5" }, ["hoursBeforeAllowed"]],
      [{ hoursBeforeAllowed: -1 }, ["hoursBeforeAllowed"]],
    ] as const)
      expect(form(data).error?.issues[0].path).toEqual(path);

    for (const [slot, field] of [
      [{ startDate: undefined }, "startDate"],
      [{ endDate: "2099-06-12" }, "endDate"],
      [{ maxParticipants: "" }, "maxParticipants"],
      [{ maxParticipants: "0" }, "maxParticipants"],
      [{ maxParticipants: "abc" }, "maxParticipants"],
      [{ maxParticipants: undefined }, "maxParticipants"],
    ] as const)
      expect(
        form({ slots: [{ ...formSlot, ...slot }] }).error?.issues[0].path,
      ).toEqual(["slots", 0, field]);
  });
});

describe("poll settings", () => {
  test("a title is required, the description is optional", () => {
    for (const data of [
      { title: "Foot", description: "À 18h" },
      { title: "Foot", description: "" },
      { title: "Foot" },
    ]) {
      expect(pollSettingsSchema.safeParse(data).data).toEqual(data);
      expect(
        updatePollSchema.safeParse({ ...data, password: "pw" }).success,
      ).toBe(true);
    }
    for (const data of [{}, { title: "" }, { title: "Foot", description: 1 }]) {
      expect(pollSettingsSchema.safeParse(data).success).toBe(false);
      expect(
        updatePollSchema.safeParse({ ...data, password: "pw" }).success,
      ).toBe(false);
    }
    expect(updatePollSchema.safeParse({ title: "Foot" }).success).toBe(false);
  });
});

describe("number of slots", () => {
  const slots = (count: number) => Array(count).fill(valid.slots[0]);

  test("50 slots at most", () => {
    expect(POLL_SLOTS_MAX_COUNT).toBe(50);
    expect(parse({ slots: slots(50) })).toBe(true);

    const res = createPollSchema.safeParse({ ...valid, slots: slots(51) });
    expect(res.success).toBe(false);
    expect(res.error?.issues).toEqual([
      expect.objectContaining({
        path: ["slots"],
        message: "Un sondage peut avoir 50 créneaux au maximum",
      }),
    ]);
  });

  test("a huge array is refused before its elements are read", () => {
    // what fits in the 1 MB body of a server action: [1,1,1,…]
    const huge = new Array(524_288).fill(1);

    const start = performance.now();
    const res = createPollSchema.safeParse({ ...valid, slots: huge });
    const duration = performance.now() - start;

    expect(res.success).toBe(false);
    // instead of one per element (about 200 MB of memory)
    expect(res.error!.issues.length).toBeLessThanOrEqual(3);
    expect(duration).toBeLessThan(100);
  });

  test("not an array is still refused", () => {
    for (const value of [undefined, null, "1", 1, {}])
      expect(parse({ slots: value })).toBe(false);
  });

  test("the creation form has the same limit", () => {
    const formSlot = {
      startDate: new Date("2099-06-12"),
      startTime: "16:00",
      endDate: new Date("2099-06-12"),
      endTime: "18:00",
      maxParticipants: 10,
    };
    const form = (count: number) =>
      pollFormSchema.safeParse({
        type: "1",
        title: "Foot",
        timeBeforeAllowedType: "1",
        slots: Array(count).fill(formSlot),
      }).success;
    expect(form(50)).toBe(true);
    expect(form(51)).toBe(false);
  });

  test("the inferred types are unchanged", () => {
    type Slots = { startDate: Date; endDate: Date; maxParticipants: number }[];
    expectTypeOf<
      z.infer<typeof createPollSchema>["slots"]
    >().toEqualTypeOf<Slots>();
    expectTypeOf<z.input<typeof createPollSchema>["slots"]>().toEqualTypeOf<
      {
        startDate: string | Date;
        endDate: string | Date;
        maxParticipants: number;
      }[]
    >();
  });
});
