import { describe, expect, it } from "vitest";
import {
  dayWithCurrentTime,
  fromDateTimeInputValue,
  resolveDateTime,
  toDateTimeInputValue,
} from "./datetime";

describe("datetime-local 值轉換", () => {
  it("轉成 YYYY-MM-DDTHH:mm（本地時間、補零、不含秒）", () => {
    expect(toDateTimeInputValue(new Date(2026, 0, 5, 9, 7, 59))).toBe("2026-01-05T09:07");
    expect(toDateTimeInputValue(new Date(2026, 11, 23, 23, 59))).toBe("2026-12-23T23:59");
  });

  it("解析回時間戳記，與轉換互為反函數（精度到分）", () => {
    const date = new Date(2026, 7, 25, 10, 0);
    expect(fromDateTimeInputValue(toDateTimeInputValue(date))).toBe(date.getTime());
  });

  it("接受帶秒的格式，但秒會被忽略", () => {
    expect(fromDateTimeInputValue("2026-08-25T10:00:30")).toBe(new Date(2026, 7, 25, 10, 0).getTime());
  });

  it("空字串、格式不符與不存在的日期回傳 null", () => {
    expect(fromDateTimeInputValue("")).toBeNull();
    expect(fromDateTimeInputValue("2026-08-25")).toBeNull();
    expect(fromDateTimeInputValue("2026-02-30T10:00")).toBeNull();
    expect(fromDateTimeInputValue("2026-13-01T10:00")).toBeNull();
    expect(fromDateTimeInputValue("2026-08-25T25:00")).toBeNull();
  });

  it("允許未來時間", () => {
    expect(fromDateTimeInputValue("2099-01-01T00:00")).toBe(new Date(2099, 0, 1, 0, 0).getTime());
  });
});

describe("dayWithCurrentTime", () => {
  it("使用所選那天的年月日與現在的時分", () => {
    const result = dayWithCurrentTime(new Date(2026, 5, 1, 0, 0), new Date(2026, 11, 23, 14, 35, 50));
    expect(result.getTime()).toBe(new Date(2026, 5, 1, 14, 35).getTime());
  });
});

describe("resolveDateTime", () => {
  const original = new Date(2026, 7, 25, 10, 0, 42).getTime();

  it("欄位沒被改動時沿用原時間戳記（保留秒數）", () => {
    expect(resolveDateTime("2026-08-25T10:00", original)).toBe(original);
  });

  it("欄位被改動時使用新的值（秒歸零）", () => {
    expect(resolveDateTime("2026-08-25T10:05", original)).toBe(new Date(2026, 7, 25, 10, 5).getTime());
  });

  it("新增收據（沒有原值）直接解析欄位", () => {
    expect(resolveDateTime("2026-08-25T10:05", null)).toBe(new Date(2026, 7, 25, 10, 5).getTime());
  });

  it("欄位被清空或無效時回傳 null", () => {
    expect(resolveDateTime("", original)).toBeNull();
    expect(resolveDateTime("", null)).toBeNull();
  });
});
