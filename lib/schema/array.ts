import { z } from "zod";

/**
 * An array schema whose length is checked BEFORE its elements.
 *
 * zod keeps one issue per invalid element: without a length limit, a 1 MB
 * request body of `[1,1,1,…]` (half a million elements) costs hundreds of MB
 * of memory per request (GHSA-mrhx-c7xc-m3w5). zod checks `.max()` before the
 * elements only since 4.6.6: this check doesn't rely on it.
 * Here a too long array is refused with a single issue, without reading its
 * elements (`abort`: `array` isn't run after it). Anything else (an array
 * short enough, or not an array at all) is validated by `array` as before, so
 * the inferred input and output types are the ones of `array`.
 */
export const lengthCheckedArray = <Element extends z.ZodType>(
  array: z.ZodArray<Element>,
  maxLength: number,
  message: string,
) =>
  z
    .custom<z.input<Element>[]>(
      (value) => !Array.isArray(value) || value.length <= maxLength,
      { error: message, abort: true },
    )
    .pipe(array);
