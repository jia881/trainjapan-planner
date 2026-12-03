import { describe, expect, it } from "vitest";
import { applyTransferPace, formatHHMM } from "./time";

describe("applyTransferPace", () => {
  it("returns the base unchanged at pace 1.0", () => {
    expect(applyTransferPace(7, 1.0)).toBe(7);
  });

  it("rounds up fractional results", () => {
    expect(applyTransferPace(3, 0.8)).toBe(3); // 2.4 -> 3
    expect(applyTransferPace(5, 1.5)).toBe(8); // 7.5 -> 8
  });

  it("keeps exact products exact", () => {
    expect(applyTransferPace(10, 0.8)).toBe(8);
    expect(applyTransferPace(4, 1.5)).toBe(6);
    expect(applyTransferPace(0, 1.5)).toBe(0);
  });

  it("rejects negative or fractional base minutes", () => {
    expect(() => applyTransferPace(-1, 1.0)).toThrow(RangeError);
    expect(() => applyTransferPace(2.5, 1.0)).toThrow(RangeError);
  });
});

describe("formatHHMM", () => {
  it("formats with zero padding", () => {
    expect(formatHHMM(0)).toBe("00:00");
    expect(formatHHMM(360)).toBe("06:00");
    expect(formatHHMM(545)).toBe("09:05");
    expect(formatHHMM(1350)).toBe("22:30");
    expect(formatHHMM(1439)).toBe("23:59");
  });

  it("rejects values outside one day or non-integers", () => {
    expect(() => formatHHMM(-1)).toThrow(RangeError);
    expect(() => formatHHMM(1440)).toThrow(RangeError);
    expect(() => formatHHMM(60.5)).toThrow(RangeError);
  });
});
