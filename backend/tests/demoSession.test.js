const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const User = require("../models/User");
const Booking = require("../models/Booking");
const ParkingSlot = require("../models/ParkingSlot");
const ParkingBlock = require("../models/ParkingBlock");
const d = require("../utils/demoSession");
const filters = require("../utils/demoRecordFilters");
const createDemoRouter = require("../routes/demoRoutes");
const shared = require("../controllers/bookingController");
const admin = require("../controllers/adminController");
const getSharedSlots = require("../utils/sharedAvailability");

const clone = value => structuredClone(value);
const id = () => new mongoose.Types.ObjectId().toString();
const equal = (a, b) => (a == null && b == null) || (a instanceof Date && b instanceof Date ? +a === +b : String(a) === String(b));
const match = (doc, filter) => Object.entries(filter).every(([key, value]) => {
  if (key === "$or") return value.some(q => match(doc, q));
  const actual = key.split(".").reduce((value, segment) => value?.[segment], doc);
  if (value && !(value instanceof Date) && typeof value === "object") return Object.entries(value).every(([op, v]) => {
    if (op === "$ne") return !equal(actual, v);
    if (op === "$gt") return actual > v;
    if (op === "$gte") return actual >= v;
    if (op === "$lt") return actual < v;
    if (op === "$lte") return actual <= v;
    if (op === "$in") return (key === "overstay.credits.bookingId" ? (doc.overstay?.credits || []).map(c => c.bookingId) : [actual]).some(actual => v.some(x => equal(actual, x)));
    throw Error("Unknown filter " + op);
  });
  return equal(actual, value);
});

function fakeDb() {
  const collections = new Map();
  return { collection(name) {
    if (collections.has(name)) return collections.get(name);
    const rows = new Map();
    const collection = { rows, indexes: [],
      createIndex: async (keys, options) => { collection.indexes.push({ keys, options }); },
      findOne: async filter => clone([...rows.values()].find(row => match(row, filter)) || null),
      insertOne: async row => { if (rows.has(row._id)) throw Object.assign(Error("duplicate"), {code: 11000}); rows.set(row._id, clone(row)); return { acknowledged: true }; },
      updateOne: async (filter, update, options = {}) => {
        const row = [...rows.values()].find(v => match(v, filter));
        if (row) { Object.assign(row, clone(update.$set)); return {modifiedCount: 1, upsertedCount: 0}; }
        if (!options.upsert) return {modifiedCount: 0, upsertedCount: 0};
        if (rows.has(filter._id)) throw Object.assign(Error("duplicate"), {code: 11000});
        rows.set(filter._id, { _id: filter._id, ...clone(update.$set) }); return {modifiedCount: 0, upsertedCount: 1};
      },
      deleteOne: async filter => { for (const [k, row] of rows) if (match(row, filter)) { rows.delete(k); return {deletedCount: 1}; } return {deletedCount: 0}; },
    };
    collections.set(name, collection); return collection;
  } };
}
function setupModels(t) {
  const db = fakeDb(); const old = mongoose.connection.db; mongoose.connection.db = db;
  t.after(() => { mongoose.connection.db = old; });
  const users = [], bookings = [], blocks = [], slots = [ { _id: id(), slotNumber: "A1", zone: "A", status: "AVAILABLE" }, { _id: id(), slotNumber: "A2", zone: "A", status: "AVAILABLE" } ];
  function query(data) {
    let value = clone(data);
    const q = { sort: () => q, lean: () => q, select: () => q,
      populate(field) { const source = field === "user" ? users : slots; const fill = row => { if (row) row[field] = clone(source.find(item => equal(item._id, row[field])) || null); }; if (Array.isArray(value)) value.forEach(fill); else fill(value); return q; },
      then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
    }; return q;
  }
  function stubModel(Model, store) {
    t.mock.method(Model, "find", filter => query(store.filter(row => match(row, filter || {}))));
    t.mock.method(Model, "findOne", filter => query(store.find(row => match(row, filter)) || null));
    t.mock.method(Model, "countDocuments", async filter => store.filter(row => match(row, filter || {})).length);
    t.mock.method(Model, "deleteMany", async filter => { for (let i = store.length - 1; i >= 0; i--) if (match(store[i], filter)) store.splice(i, 1); return { acknowledged: true }; });
    t.mock.method(Model, "deleteOne", async filter => { const i = store.findIndex(row => match(row, filter)); if (i >= 0) store.splice(i, 1); return { acknowledged: true, deletedCount: i >= 0 ? 1 : 0 }; });
    t.mock.method(Model, "findOneAndUpdate", (filter, update) => { const row = store.find(item => match(item, filter)); if (row) Object.assign(row, clone(update.$set)); return query(row || null); });
  }
  stubModel(User, users); stubModel(Booking, bookings); stubModel(ParkingSlot, slots); stubModel(ParkingBlock, blocks);
  t.mock.method(ParkingBlock,"create",async data=>{const row={_id:id(),...clone(data)};blocks.push(row);return clone(row)});
  t.mock.method(User, "create", async data => { const row = { _id: id(), createdAt: new Date(), ...clone(data) }; users.push(row); return clone(row); });
  t.mock.method(Booking, "create", async data => { const row = { _id: id(), createdAt: new Date(), ...clone(data) }; bookings.push(row); const response = clone(row); response.populate = async field => { response[field] = clone(slots.find(s => equal(s._id, row[field]))); }; return response; });
  t.mock.method(Booking, "distinct", async (field, filter) => [...new Set(bookings.filter(row => match(row,filter)).map(row => row[field]))]);
  t.mock.method(ParkingSlot, "findById", async key => { const row = slots.find(slot => equal(slot._id, key)); return row ? Object.assign(clone(row), { async save() { row.status = this.status; } }) : null; });
  t.mock.method(ParkingSlot, "updateOne", async (filter, update) => { const row = slots.find(v => match(v, filter)); if (row) Object.assign(row, clone(update.$set)); return { modifiedCount: row ? 1 : 0 }; });
  return { db, users, bookings, slots, blocks };
}
function responseFor(call) {
  return new Promise((resolve, reject) => {
    let status = 200, token, opts;
    const res = { status(code) { status = code; return this; }, cookie(name, value, options) { assert.equal(name, "intellipark_demo"); token = value; opts = options; return this; }, json(body) { resolve({ status, body, token, opts }); return this; } };
    call(res, err => err ? resolve({ status: err.statusCode, error: err.message }) : reject(Error("Unexpected next")));
  });
}

test("ten-day expiry and cleanup filters never match normal accounts", () => {
  const now = new Date("2026-12-28T10:00:00Z");
  assert.equal(d.expiresFrom(now).toISOString(), "2027-01-07T10:00:00.000Z");
  assert.equal(d.DEMO_TTL_MS, 864000000);
  assert.equal(match({isDemo: false, demoExpiresAt: new Date(0)}, filters.expiredDemoRecords(now)), false);
  assert.equal(match({isDemo: true, demoExpiresAt: new Date(0)}, filters.expiredDemoRecords(now)), true);
  for (const Model of [User, Booking]) assert.ok(Model.schema.indexes().some(([keys, options]) => keys.demoExpiresAt === 1 && options.expireAfterSeconds === 0 && options.partialFilterExpression.isDemo === true));
});

test("real and demo routes share records, preserve privacy and enforce demo-only reset", async t => {
  const { db, users, bookings, slots } = setupModels(t);
  const real = { _id: id(), name: "Private Customer", email: "private@example.invalid", role: "user", isDemo: false }; users.push(real);
  const realAdmin = { _id: id(), name: "Real admin", role: "admin", isDemo: false }; users.push(realAdmin);
  const router = createDemoRouter();
  const invoke = (method, routePath, {body = {}, params = {}, cookie, query = {}} = {}) => responseFor((res, next) => router.stack.find(layer => layer.route?.path === routePath && layer.route.methods[method.toLowerCase()]).route.stack.at(-1).handle({ body, params, cookies: {intellipark_demo: cookie}, query }, res, next));
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const reserve = (slot, startTime, endTime) => ({ parkingSlotId: slot._id, bookingDate: date, startTime, endTime });
  const realBooking = await responseFor((res, next) => shared.createBooking({ user: real, body: reserve(slots[0], "09:00", "11:00") }, res, next));
  assert.equal(realBooking.status, 201);
  const a = await invoke("POST", "/session"), b = await invoke("POST", "/session");
  assert.equal(a.status, 201); assert.equal(b.status, 201); assert.notEqual(a.token, b.token);
  assert.equal(a.opts.httpOnly, true); assert.equal(a.opts.path, "/api/demo");
  assert.ok(db.collection("demo_sessions").indexes.some(i => i.options.expireAfterSeconds === 0));
  assert.ok(users.find(u => equal(u._id, a.body.user._id)).isDemo);
  const auth = require("../controllers/authController");
  const denied = await responseFor((res, next) => auth.login({body: {email: a.body.user.email, password: "irrelevant"}}, res, next));
  assert.equal(denied.status, 401);
  const demoSlots = (await invoke("GET", "/parking", {cookie: a.token})).body.slots;
  assert.deepEqual(demoSlots.map(s => s._id), (await getSharedSlots()).map(s => s._id));
  const conflict = await invoke("POST", "/bookings", {cookie: a.token, body: reserve(slots[0], "10:00", "12:00")});
  assert.equal(conflict.status, 409);
  const demoBooking = await invoke("POST", "/bookings", {cookie: a.token, body: reserve(slots[0], "11:00", "13:00")});
  assert.equal(demoBooking.status, 201); assert.equal(demoBooking.body.booking.isDemo, true);
  assert.equal((await responseFor((res, next) => shared.createBooking({user: real, body: reserve(slots[0], "12:00", "14:00")}, res, next))).status, 409);
  assert.equal((await invoke("GET", "/bookings/my", {cookie: a.token})).body.bookings.length, 1);
  assert.equal((await invoke("GET", "/bookings/my", {cookie: b.token})).body.bookings.length, 0);
  assert.equal((await invoke("GET", "/admin/bookings", {cookie: a.token})).status, 403);
  await invoke("PUT", "/session/role", {cookie: a.token, body: {role: "admin"}});
  const list = (await invoke("GET", "/admin/bookings", {cookie: a.token})).body.bookings;
  assert.equal(list.length, 2);
  assert.ok(list.some(x => x.isDemo && x.canManage));
  const privateRow = list.find(x => !x.isDemo);
  assert.equal(privateRow.user.name, "Registered user"); assert.equal(privateRow.user.email, undefined); assert.equal(privateRow.canManage, false); assert.notEqual(privateRow._id, realBooking.body.booking._id);
  assert.equal((await invoke("PUT", "/admin/bookings/:id/cancel", {cookie: a.token, params: {id: realBooking.body.booking._id}})).status, 403);
  assert.equal((await invoke("POST", "/parking", {cookie: a.token, body: {slotNumber: "NEW"}})).status, 403);
  const full = await responseFor((res, next) => admin.getAllBookings({user: realAdmin}, res, next));
  assert.ok(full.body.bookings.some(x => x._id === demoBooking.body.booking._id && x.isDemo));
  assert.ok(full.body.bookings.some(x => x.user.name === real.name));
  const sharedStats = await responseFor((res, next) => admin.getStats({user: realAdmin}, res, next));
  assert.equal(sharedStats.body.stats.bookings.total, 2);
  assert.equal((await invoke("PUT", "/admin/bookings/:id/cancel", {cookie: a.token, params: {id: demoBooking.body.booking._id}})).status, 200);
  const reset = await invoke("POST", "/session/reset", {cookie: a.token});
  assert.equal(reset.body.user.role, "user");
  assert.equal(bookings.length, 1); assert.equal(bookings[0]._id, realBooking.body.booking._id);
  assert.ok(users.some(u => u._id === b.body.user._id)); assert.ok(users.some(u => u._id === real._id));
  assert.equal(slots.length, 2);
  const expired = { _id: id(), isDemo: true, demoExpiresAt: new Date(0), role: "user" }; users.push(expired); bookings.push({ _id: id(), user: expired._id, isDemo: true, demoExpiresAt: new Date(0) });
  await d.cleanupExpiredDemoData(); assert.equal(bookings.length, 1); assert.ok(!users.some(u => u._id === expired._id)); assert.ok(users.some(u => u._id === real._id));
  // Overlapping intervals with different start times are serialized across modes.
  const [x, y] = await Promise.all([
    responseFor((res,next) => shared.createBooking({user: real, body: reserve(slots[1], "15:00", "17:00")}, res, next)),
    invoke("POST", "/bookings", {cookie: a.token, body: reserve(slots[1], "16:00", "18:00")}),
  ]);
  assert.deepEqual([x.status, y.status].sort(), [201, 409]);
  const now = new Date();
  const activeDemo = { _id: id(), user: a.body.user._id, parkingSlot: slots[0]._id, bookingDate: new Date(now.getFullYear(), now.getMonth(), now.getDate()), startTime: "00:00", endTime: "23:59", status: "CONFIRMED", isDemo: true, demoExpiresAt: d.expiresFrom(now) };
  bookings.push(activeDemo);
  if (now.getHours() !== 23 || now.getMinutes() !== 59) assert.equal((await getSharedSlots()).find(s => s._id === slots[0]._id).status, "OCCUPIED");
  assert.equal(slots[0].status, "AVAILABLE");
  activeDemo.demoExpiresAt = new Date(0);
  await d.cleanupExpiredDemoData();
  assert.equal((await getSharedSlots()).find(s => s._id === slots[0]._id).status, "AVAILABLE");
  // Customer simulation and admin cash recording use the same demo-owned booking.
  const payable = { _id: id(), user: a.body.user._id, parkingSlot: slots[0]._id, bookingDate: now, startTime: "09:00", endTime: "10:00", status: "COMPLETED", totalCost: 5, isDemo: true, demoExpiresAt: d.expiresFrom(now), overstay: { penaltyCents: 250 } };
  const cash = { ...payable, _id: id() };
  bookings.push(payable,cash);
  const payPath = "/bookings/:id/pay-penalty", cashPath = "/admin/bookings/:id/penalty-paid";
  assert.equal((await invoke("PUT",payPath,{cookie:b.token,params:{id:payable._id}})).status,404);
  assert.equal((await invoke("PUT",cashPath,{cookie:a.token,params:{id:cash._id}})).status,403);
  const simulated = await invoke("PUT",payPath,{cookie:a.token,params:{id:payable._id}});
  assert.equal(simulated.status,200); assert.equal(simulated.body.booking.billing.penaltyPaymentStatus,"PAID");
  assert.equal(simulated.body.booking.billing.penaltyPaymentMethod,"DEMO_PAYMENT");
  await invoke("PUT","/session/role",{cookie:a.token,body:{role:"admin"}});
  const paidCash = await invoke("PUT",cashPath,{cookie:a.token,params:{id:cash._id}});
  assert.equal(paidCash.status,200); assert.equal(paidCash.body.booking.billing.penaltyPaymentMethod,"CASH");
  assert.equal((await invoke("PUT",cashPath,{cookie:a.token,params:{id:realBooking.body.booking._id}})).status,404);
  await invoke("PUT","/session/role",{cookie:a.token,body:{role:"user"}});
  const customer = (await invoke("GET","/bookings/my",{cookie:a.token})).body.bookings.find(b=>b._id===cash._id);
  assert.equal(customer.billing.penaltyDueCents,0); assert.equal(customer.billing.penaltyPaymentMethod,"CASH");
  assert.equal(customer.penaltyPayment,undefined);
});

test("verified late departure blocks the next check-in, settles once, and credits only the affected booking", async t => {
  const { bookings, slots } = setupModels(t);
  const attendance = require("../utils/parkingAttendance");
  const { attachBilling } = require("../utils/bookingBilling");
  const day = new Date(); day.setDate(day.getDate() - 1); day.setHours(0,0,0,0);
  const at = (h,m=0) => { const v = new Date(day); v.setHours(h,m); return v; };
  const row = (startTime, endTime, options = {}) => ({ _id:id(), user:id(), parkingSlot:slots[0]._id, bookingDate:day, startTime,endTime,status:"CONFIRMED",totalCost:5,isDemo:false,...options });
  const first = row("16:00","17:00"), next = row("17:00","18:00");
  bookings.push(first,next);
  await attendance.checkInReservation(first._id, undefined, at(16));
  assert.equal((await getSharedSlots())[0].overstaying,true);
  const waiting = (await attachBilling([next]))[0];
  assert.equal(waiting.billing.waitingForDeparture,true);
  await assert.rejects(attendance.checkInReservation(next._id,undefined,at(17,5)), /previous vehicle/);
  assert.equal((await responseFor((res,n) => shared.cancelBooking({params:{id:first._id},user:{_id:first.user}},res,n))).status,409);
  const done = await attendance.completeReservation(first._id,undefined,0,at(17,20));
  assert.equal(done.billing.penaltyCents,250);
  assert.equal(done.billing.creditIssuedCents,167);
  assert.equal(done.overstay.credits,undefined);
  const repeated = await attendance.completeReservation(first._id,undefined,0,at(17,45));
  assert.equal(repeated.billing.penaltyCents,250);
  const credited = (await attachBilling([next]))[0];
  assert.equal(credited.billing.creditCents,167);
  assert.equal(credited.billing.netCents,333);
  assert.equal(credited.billing.waitingForDeparture,false);
  assert.equal((await getSharedSlots())[0].overstaying,false);
  await attendance.checkInReservation(next._id,undefined,at(17,20));
  assert.equal((await attendance.completeReservation(next._id,undefined,0,at(18))).billing.penaltyCents,0);
  const noShow = row("19:00","20:00"); bookings.push(noShow);
  const closed = await attendance.completeReservation(noShow._id,undefined,0,at(21));
  assert.equal(closed.noShow,true); assert.equal(closed.billing.penaltyCents,0);
  const demoUser = id();
  const ds = row("10:00","11:00",{isDemo:true,user:demoUser,demoExpiresAt:d.expiresFrom(new Date())});
  const dt = row("11:00","12:00",{isDemo:true,user:demoUser,demoExpiresAt:d.expiresFrom(new Date())});
  const realTarget = row("11:00","12:00");
  bookings.push(ds,dt,realTarget);
  await assert.rejects(attendance.checkInReservation(ds._id,id(),at(10)), /not found/);
  await attendance.checkInReservation(ds._id,demoUser,at(10));
  const simulated = await attendance.simulateOverstayReservation(ds._id,demoUser,20,at(10,1));
  assert.equal(simulated.billing.penaltyCents,250);
  const rows = await attachBilling([dt,realTarget]);
  assert.equal(rows[0].billing.creditCents,167);
  assert.equal(rows[1].billing.creditCents,0);
  const ds2 = row("13:00","14:00",{isDemo:true,user:demoUser,demoExpiresAt:d.expiresFrom(new Date())});
  const dt2 = row("14:00","15:00",{isDemo:true,user:demoUser,demoExpiresAt:d.expiresFrom(new Date())});
  bookings.push(ds2,dt2);
  await attendance.checkInReservation(ds2._id,demoUser,at(13));
  for (const invalid of [undefined,0,-1,1.5,"90",14401,null]) {
    await assert.rejects(attendance.simulateOverstayReservation(ds2._id,demoUser,invalid,at(13)), /whole number/);
  }
  await assert.rejects(attendance.simulateOverstayReservation(ds2._id,undefined,90,at(13)), /demo-only/);
  assert.equal(ds2.status,"CONFIRMED");
  const long = await attendance.simulateOverstayReservation(ds2._id,demoUser,90,at(13));
  assert.equal(long.billing.overdueMinutes,90);
  assert.equal(long.billing.penaltyCents,1125);
  assert.equal(long.billing.creditIssuedCents,500);
  assert.equal(+new Date(long.checkedOutAt),+at(15,30));
  assert.equal((await attachBilling([dt2]))[0].billing.creditCents,500);
  const retry = await attendance.simulateOverstayReservation(ds2._id,demoUser,180,at(13));
  assert.equal(retry.billing.overdueMinutes,90);
  assert.equal(retry.billing.penaltyCents,1125);
});


test("real cash receipts are exact, admin-scoped, private and idempotent", async t => {
  const { bookings,slots } = setupModels(t);
  const payments = require("../utils/penaltyPayments");
  const { attachBilling } = require("../utils/bookingBilling");
  const customer = id(), administrator = id();
  const booking = { _id:id(), user:customer, parkingSlot:slots[0]._id, bookingDate:new Date(), startTime:"10:00", endTime:"11:00", status:"COMPLETED", totalCost:5, isDemo:false, overstay:{penaltyCents:250,credits:[]} };
  const noPenalty = {...booking,_id:id(),overstay:{penaltyCents:0}};
  const demo = {...booking,_id:id(),isDemo:true,demoExpiresAt:d.expiresFrom(new Date())};
  bookings.push(booking,noPenalty,demo);
  const before = (await attachBilling([booking]))[0];
  assert.equal(before.billing.penaltyPaymentStatus,"DUE"); assert.equal(before.billing.penaltyDueCents,250);
  await assert.rejects(payments.simulatePenaltyPayment(booking._id,customer),/not available/);
  await assert.rejects(payments.recordCashPayment(noPenalty._id,administrator),/no assessed penalty/);
  await assert.rejects(payments.recordCashPayment(demo._id,administrator),/not available/);
  const first = await responseFor((res,next)=>admin.markPenaltyPaid({params:{id:booking._id},user:{_id:administrator}},res,next));
  assert.equal(first.status,200);
  const bill = first.body.booking.billing;
  assert.equal(bill.penaltyDueCents,0); assert.equal(bill.penaltyPaidCents,250);
  assert.equal(bill.penaltyPaymentMethod,"CASH"); assert.equal(bill.netCents,750);
  assert.equal(first.body.booking.penaltyPayment,undefined);
  const original = structuredClone(booking.penaltyPayment);
  await Promise.all([payments.recordCashPayment(booking._id,administrator),payments.recordCashPayment(booking._id,id())]);
  assert.deepEqual(booking.penaltyPayment,original);
  const after = (await attachBilling([booking]))[0];
  assert.equal(after.billing.penaltyPaymentStatus,"PAID"); assert.equal(after.billing.penaltyDueCents,0);
});

test("24-hour reservations stay consistent across midnight in shared inventory, billing and attendance", async t => {
  const { bookings, slots } = setupModels(t);
  const { shiftDay, bounds } = require("../utils/bookingSchedule");
  const attendance = require("../utils/parkingAttendance");
  const { attachBilling } = require("../utils/bookingBilling");
  const day = shiftDay(new Date(),1), following = shiftDay(day,1);
  const dateString = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
  const at = (date,h,m=0) => { const v=new Date(date); v.setHours(h,m); return v; };
  const user = {_id:id(),isDemo:false}, nextUser = {_id:id(),isDemo:false};
  const request = (who,slot,date,startTime,endTime,demoSession) => responseFor((res,next)=>shared.createBooking({user:who,demoSession,body:{parkingSlotId:slot._id,bookingDate:dateString(date),startTime,endTime}},res,next));
  const overnight = await request(user,slots[0],day,"23:00","01:00");
  assert.equal(overnight.status,201); assert.equal(overnight.body.booking.totalCost,10);
  const source=bookings.find(b=>b._id===overnight.body.booking._id);
  assert.equal(+bounds(source).end,+at(following,1));
  assert.equal((await request(nextUser,slots[0],following,"00:00","01:00")).status,409);
  assert.equal((await request(user,slots[1],following,"00:00","02:00")).status,409);
  const successor = await request(nextUser,slots[0],following,"01:00","02:00");
  assert.equal(successor.status,201); assert.equal(successor.body.booking.totalCost,5);
  const target = bookings.find(b=>b._id===successor.body.booking._id);
  const free = await responseFor((res,next)=>shared.getBookedTimesForSlot({params:{slotId:slots[0]._id},query:{date:dateString(following)}},res,next));
  assert.equal(free.status,200);
  assert.ok(free.body.bookings.some(b=>b.startMinute===0 && b.endMinute===60));
  assert.ok(free.body.bookings.some(b=>b.startMinute===60 && b.endMinute===120));
  const arrivalDay = await responseFor((res,next)=>shared.getBookedTimesForSlot({params:{slotId:slots[0]._id},query:{date:dateString(day)}},res,next));
  assert.ok(arrivalDay.body.bookings.some(b=>b.startMinute===1380 && b.endMinute===1500));
  assert.ok(arrivalDay.body.bookings.some(b=>b.startMinute===1500 && b.endMinute===1560));
  assert.equal((await getSharedSlots({},at(following,0,30)))[0].status,"OCCUPIED");
  assert.equal((await getSharedSlots({},at(following,2)))[0].status,"AVAILABLE");
  assert.equal(slots[0].status,"AVAILABLE");
  await attendance.checkInReservation(source._id,undefined,at(day,23));
  assert.equal((await getSharedSlots({},at(following,0,30)))[0].overstaying,false);
  assert.equal((await getSharedSlots({},at(following,1,20)))[0].overstaying,true);
  const settled = await attendance.completeReservation(source._id,undefined,0,at(following,1,20));
  assert.equal(settled.billing.penaltyCents,250);
  assert.equal((await attachBilling([target]))[0].billing.creditCents,167);
  const demoUser={_id:id(),isDemo:true}, demoSession={expiresAt:d.expiresFrom(new Date())};
  const demoNight=await request(demoUser,slots[1],day,"22:00","02:00",demoSession);
  // Different users/slots, but a demo reservation may also cross midnight.
  assert.equal(demoNight.status,201); assert.equal(demoNight.body.booking.totalCost,20);
  assert.equal((await request(demoUser,slots[1],shiftDay(day,2),"23:00","04:00",demoSession)).status,400);
  const fullDay=await request({_id:id(),isDemo:false},slots[1],shiftDay(day,3),"00:00","00:00");
  assert.equal(fullDay.status,201); assert.equal(fullDay.body.booking.totalCost,120);
});


test("vehicle type, rate, timed blocks and session-scoped unblocking are enforced server-side", async t => {
  const {bookings,slots,blocks}=setupModels(t);
  const {createBlock,removeBlock,listBlocks}=require("../utils/parkingBlocks");
  const {shiftDay,bounds}=require("../utils/bookingSchedule");
  const {calculateSettlement}=require("../utils/overstayPolicy");
  slots[1].vehicleType="BIKE";
  const day=shiftDay(new Date(),1), nextDay=shiftDay(day,1);
  const dateString = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
  const at=(date,h,m=0)=>{const v=new Date(date);v.setHours(h,m,0,0);return v};
  const actor=id(), real={_id:id(),isDemo:false}, bikeUser={_id:id(),isDemo:false};
  const make=(who,slot,type,date,startTime,endTime,demoSession)=>responseFor((res,next)=>shared.createBooking({user:who,demoSession,body:{parkingSlotId:slot._id,vehicleType:type,bookingDate:dateString(date),startTime,endTime}},res,next));
  assert.equal((await make(real,slots[0],"BIKE",day,"09:00","10:00")).status,409);
  assert.equal((await make(real,slots[1],"CAR",day,"09:00","10:00")).status,409);
  const car=await make(real,slots[0],"CAR",day,"09:00","10:00"),bike=await make(bikeUser,slots[1],"BIKE",day,"09:00","10:00");
  assert.equal(car.body.booking.totalCost,5); assert.equal(bike.body.booking.totalCost,2);
  assert.equal(bike.body.booking.hourlyRate,2); assert.equal(bike.body.booking.vehicleType,"BIKE");
  const bikeBooking=bookings.find(b=>b._id===bike.body.booking._id);
  assert.equal(calculateSettlement(bikeBooking,at(day,11),[]).penaltyCents,275);
  await assert.rejects(createBlock(slots[0]._id,{mode:"scheduled",date:dateString(day),startTime:"09:30",endTime:"11:00"},actor),/conflict/);
  const block=await createBlock(slots[0]._id,{mode:"scheduled",date:dateString(day),startTime:"23:00",endTime:"02:00"},actor);
  assert.equal((await make({_id:id(),isDemo:false},slots[0],"CAR",nextDay,"01:00","02:00")).status,409);
  const available=await responseFor((res,next)=>shared.getBookedTimesForSlot({user:real,params:{slotId:slots[0]._id},query:{date:dateString(nextDay)}},res,next));
  assert.ok(available.body.bookings.some(b=>b.kind==="BLOCKED"&&b.startMinute===0&&b.endMinute===120));
  assert.equal((await getSharedSlots({},at(nextDay,1)))[0].status,"BLOCKED");
  assert.equal((await getSharedSlots({},at(nextDay,2)))[0].status,"AVAILABLE");
  const demo={_id:id(),isDemo:true}, session={expiresAt:d.expiresFrom(new Date())};
  await assert.rejects(removeBlock(slots[0]._id,block._id,demo._id),/read-only/);
  await removeBlock(slots[0]._id,block._id,null);
  assert.equal((await make({_id:id(),isDemo:false},slots[0],"CAR",nextDay,"01:00","02:00")).status,201);
  const ownBlock=await createBlock(slots[1]._id,{mode:"scheduled",date:dateString(day),startTime:"17:00",endTime:"19:00"},demo._id,session);
  assert.equal((await getSharedSlots({},at(day,18),demo._id))[1].status,"BLOCKED");
  assert.equal((await getSharedSlots({},at(day,18)))[1].status,"AVAILABLE");
  assert.equal((await make(demo,slots[1],"BIKE",day,"17:00","18:00",session)).status,409);
  assert.equal((await make({_id:id(),isDemo:false},slots[1],"BIKE",day,"17:00","18:00")).status,201);
  assert.equal((await listBlocks(slots[1]._id,demo._id)).length,1);
  assert.equal((await listBlocks(slots[1]._id,id())).length,0);
  await assert.rejects(removeBlock(slots[1]._id,ownBlock._id,id()),/read-only/);
  await removeBlock(slots[1]._id,ownBlock._id,demo._id);
  assert.equal(blocks.length,0);
  const manual=await createBlock(slots[0]._id,{mode:"now"},actor,null,at(shiftDay(day,4),8));
  assert.equal(manual.endAt,null);
  assert.equal((await getSharedSlots({},at(shiftDay(day,4),9)))[0].status,"BLOCKED");
  await removeBlock(slots[0]._id,manual._id,null);
  assert.equal((await getSharedSlots({},at(shiftDay(day,4),9)))[0].status,"AVAILABLE");
});

test("vehicle inventory upgrade preserves existing spaces and does not reseed deleted bikes", async t => {
  const {slots}=setupModels(t);
  t.mock.method(ParkingSlot,"updateMany",async (filter,update)=>{for(const slot of slots)if(slot.vehicleType===undefined)Object.assign(slot,update.$set)});
  ParkingSlot.updateOne.mock.mockImplementation(async (filter,update,options)=>{
    const existing=slots.find(s=>s.slotNumber===filter.slotNumber);
    if(!existing && options.upsert){slots.push({_id:id(),slotNumber:filter.slotNumber,...clone(update.$setOnInsert)});return {upsertedCount:1};}
    return {upsertedCount:0};
  });
  const before=slots.map(s=>s._id);
  const upgrade=require("../utils/vehicleInventory");
  await upgrade();
  assert.equal(slots.filter(s=>s.vehicleType==="BIKE").length,8);
  assert.deepEqual(slots.filter(s=>s.vehicleType==="CAR").map(s=>s._id),before);
  slots.splice(slots.findIndex(s=>s.vehicleType==="BIKE"),1);
  await upgrade();
  assert.equal(slots.filter(s=>s.vehicleType==="BIKE").length,7);
});
