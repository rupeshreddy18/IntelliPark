import test from "node:test";
import assert from "node:assert/strict";
import { TIME_SLOTS } from "../src/utils/constants.js";
import { durationHours, endMinute, getAvailableEndTimes, endsNextDay } from "../src/utils/reservationTimes.js";
test("all 24 arrival hours and next-day departure options", () => {
  assert.equal(TIME_SLOTS.length,24);
  assert.equal(TIME_SLOTS[0],"00:00");
  assert.equal(TIME_SLOTS[23],"23:00");
  assert.deepEqual(getAvailableEndTimes("23:00",[],4),["00:00","01:00","02:00","03:00"]);
  assert.equal(durationHours("23:00","01:00"),2);
  assert.equal(durationHours("00:00","00:00"),24);
  assert.equal(endsNextDay("23:00","01:00"),true);
  assert.equal(endMinute("23:00","01:00"),1500);
});
test("prior-day occupancy and tomorrow's reservations restrict midnight crossings", () => {
  assert.deepEqual(getAvailableEndTimes("23:00",[{startMinute:1500,endMinute:1560}],24),["00:00","01:00"]);
  assert.deepEqual(getAvailableEndTimes("00:00",[{startMinute:0,endMinute:60}],24),[]);
  assert.equal(getAvailableEndTimes("01:00",[{startMinute:0,endMinute:60}],4).length,4);
});
