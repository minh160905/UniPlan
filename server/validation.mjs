export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const reject = (message, status = 400) => { throw new ApiError(status, message); };
export const records = (value, label, max = 50) => {
  if (!Array.isArray(value) || value.length > max) reject(`${label} phải là danh sách tối đa ${max} mục.`);
  return value;
};
export const object = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) reject('Dữ liệu phải là một đối tượng JSON.');
  return value;
};
export function string(value, label, max, min = 1) {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max) {
    reject(`${label} phải có từ ${min} đến ${max} ký tự.`);
  }
  return value.trim();
}
export function option(value, label, choices) {
  if (!choices.includes(value)) reject(`${label} không hợp lệ.`);
  return value;
}
export function number(value, label, min, max, integer = true) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    reject(`${label} phải nằm trong khoảng ${min}–${max}.`);
  }
  return value;
}
export function boolean(value, label) {
  if (typeof value !== 'boolean') reject(`${label} không hợp lệ.`);
  return value;
}
export function id(value) {
  if (!/^\d+$/.test(String(value))) reject('Mã bản ghi không hợp lệ.');
  return number(Number(value), 'Mã bản ghi', 1, Number.MAX_SAFE_INTEGER);
}
export function email(value) {
  const address = string(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(address)) reject('Địa chỉ email không hợp lệ.');
  return address;
}
export function password(value, min = 8) {
  if (typeof value !== 'string' || value.length < min || value.length > 128) reject(`Mật khẩu phải có từ ${min} đến 128 ký tự.`);
  return value;
}
export function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) reject('Ngày phải có định dạng YYYY-MM-DD.');
  const time = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(+time) || time.toISOString().slice(0, 10) !== value) reject('Ngày không hợp lệ.');
  return value;
}
export function time(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) reject('Giờ phải có định dạng HH:mm.');
  return value;
}
export function dateTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value)) reject('Ngày giờ không hợp lệ.');
  date(value.slice(0, 10));
  time(value.slice(11, 16));
  const parsed = new Date(/[Z+-]/.test(value.slice(16)) ? value : value + '+07:00');
  if (!Number.isFinite(+parsed)) reject('Ngày giờ không hợp lệ.');
  return parsed.toISOString();
}
export function link(value) {
  if (value == null || value === '') return null;
  const address = string(value, 'Liên kết tài liệu', 2048);
  let parsed;
  try { parsed = new URL(address); } catch { reject('Liên kết tài liệu không hợp lệ.'); }
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) reject('Liên kết tài liệu phải dùng HTTP hoặc HTTPS.');
  return parsed.href;
}
