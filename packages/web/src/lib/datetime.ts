/**
 * `<input type="datetime-local">` 的值格式為本地時間的 `YYYY-MM-DDTHH:mm`（沒有時區、沒有秒）。
 * 這裡集中處理它與時間戳記之間的轉換。
 */

const pad = (n: number) => String(n).padStart(2, "0");

export function toDateTimeInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/;

/** 解析成本地時間的時間戳記；格式不符或日期不存在（例如 2 月 30 日）回傳 null */
export function fromDateTimeInputValue(value: string): number | null {
  const match = PATTERN.exec(value);
  if (!match) return null;
  const [y, mo, d, h, mi] = match.slice(1).map(Number);
  const date = new Date(y, mo - 1, d, h, mi);
  const valid =
    date.getFullYear() === y &&
    date.getMonth() === mo - 1 &&
    date.getDate() === d &&
    date.getHours() === h &&
    date.getMinutes() === mi;
  return valid ? date.getTime() : null;
}

/** 以指定那天的年月日，搭配現在的時與分（記帳時預設為「所選那天的此刻」） */
export function dayWithCurrentTime(day: Date, now: Date = new Date()): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), now.getHours(), now.getMinutes());
}

/**
 * 欄位值轉時間戳記。編輯舊收據時，若欄位沒被改動（分鐘層級相同）就原樣沿用原時間戳記，
 * 避免單純開啟再儲存就把原本的秒數捨去、讓 executed_at 無端改變。
 */
export function resolveDateTime(value: string, original: number | null): number | null {
  if (original !== null && value === toDateTimeInputValue(new Date(original))) return original;
  return fromDateTimeInputValue(value);
}
