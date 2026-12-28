import { TIME_SLOTS } from "./constants.js";
export function clockMinutes(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}
export function endMinute(start, end) {
  const first = clockMinutes(start), last = clockMinutes(end);
  return last <= first ? last + 1440 : last;
}
export function durationHours(start, end) { return (endMinute(start, end) - clockMinutes(start)) / 60; }
export function getAvailableEndTimes(start, intervals, maxHours = 24) {
  const first = clockMinutes(start);
  return TIME_SLOTS.filter(end => {
    const last = endMinute(start, end);
    return last - first <= maxHours * 60 && !intervals.some(row => first < row.endMinute && last > row.startMinute);
  }).sort((a, b) => endMinute(start, a) - endMinute(start, b));
}
export const endsNextDay = (start, end) => !!start && !!end && end <= start;
