const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateSettlement, bounds } = require("../utils/overstayPolicy");
const day = new Date(2026, 11, 28);
const slot = (id, startTime, endTime, extra = {}) => ({ _id:id, user:id, bookingDate:day,startTime,endTime,totalCost:5,status:"CONFIRMED",...extra });
const first = slot("a","16:00","17:00");
const next = slot("b","17:00","18:00");
const departure = (h,m) => new Date(2026,11,28,h,m);
test("on-time checkout and unimpacted grace are free", () => {
  assert.equal(calculateSettlement(first, departure(17,0), []).penaltyCents,0);
  assert.equal(calculateSettlement(first, departure(17,5), []).penaltyCents,0);
  assert.equal(calculateSettlement(first, departure(17,20), []).penaltyCents,188);
});
test("affected successor receives proportional compensation even within grace", () => {
  const result = calculateSettlement(first, departure(17,20), [next]);
  assert.equal(result.penaltyCents,250);
  assert.deepEqual(result.credits,[{bookingId:"b",amountCents:167,blockedMinutes:20}]);
  assert.equal(calculateSettlement(first,departure(17,4),[next]).penaltyCents,50);
});
test("multiple successors and prior credits capped at each original charge", () => {
  const third=slot("c","18:00","19:00");
  const settled=calculateSettlement(first,departure(18,30),[next,third],new Map([["b",400]]));
  assert.equal(settled.penaltyCents,1125);
  assert.deepEqual(settled.credits.map(c=>c.amountCents),[100,250]);
});
test("cancellation before interval not credited; cancellation during delay credits lost time", () => {
  assert.equal(calculateSettlement(first,departure(17,20),[{...next,status:"CANCELLED",cancelledAt:departure(16,50)}]).credits.length,0);
  assert.equal(calculateSettlement(first,departure(17,20),[{...next,status:"CANCELLED",cancelledAt:departure(17,10)}]).credits[0].amountCents,83);
});
test("demo settlements cannot compensate real or other-session bookings", () => {
  const source={...first,isDemo:true,user:"demo-a"};
  assert.deepEqual(calculateSettlement(source,departure(17,20),[next,{...next,isDemo:true,user:"demo-b"},{...next,_id:"demo-owned",isDemo:true,user:"demo-a"}]).credits.map(x=>x.bookingId),["demo-owned"]);
});
test("overstay crossing midnight compensates a next-day reservation", () => {
  const following = new Date(2026,11,29);
  const late=slot("late","22:00","23:00");
  const midnight=slot("midnight","00:00","01:00",{bookingDate:following});
  assert.equal(calculateSettlement(late,new Date(2026,11,29,0,30),[midnight]).credits[0].amountCents,250);
});
