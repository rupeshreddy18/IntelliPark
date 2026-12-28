const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const Block = require("../models/ParkingBlock");
const ParkingSlot = require("../models/ParkingSlot");
const AppError = require("./AppError");
const withLocks = require("./bookingLocks");
const { visibleRecords } = require("./demoRecordFilters");
const { bounds, parseBookingDate, shiftDay, relativeMinutes } = require("./bookingSchedule");
const fail = (message, status=400) => { throw new AppError(message,status); };
const scope = (demoUserId, now = new Date()) => demoUserId ? { $or: [{ isDemo: { $ne: true } }, { isDemo: true, user: demoUserId, demoExpiresAt: { $gt: now } }] } : { isDemo: { $ne: true } };
const owned = demoUserId => demoUserId ? { isDemo: true, user: demoUserId, demoExpiresAt: { $gt: new Date() } } : { isDemo: { $ne: true } };
const until = b => Math.min(b.endAt == null ? Infinity : +new Date(b.endAt), b.isDemo && b.demoExpiresAt ? +new Date(b.demoExpiresAt) : Infinity);
const overlapsBlock = (block, interval) => +new Date(block.startAt) < +interval.end && until(block) > +interval.start;
const visibleBlocks = (filter, demoUserId, now=new Date()) => Block.find({ ...filter,...scope(demoUserId,now) }).lean();
async function blockedDuring(slotId, interval, demoUserId) {
  const blocks = await visibleBlocks({ parkingSlot: slotId, startAt: { $lt: interval.end } },demoUserId);
  return blocks.some(b=>overlapsBlock(b,interval));
}
function timeLabel(value) {
  if(!value)return null;
  const d=new Date(value), pad=n=>String(n).padStart(2,"0");
  return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())+" "+pad(d.getHours())+":"+pad(d.getMinutes());
}
const publicBlock = (b,demoUserId) => ({ _id:b._id, startAt:b.startAt, endAt:b.endAt, startLabel:timeLabel(b.startAt), endLabel:timeLabel(b.endAt), isDemo:!!b.isDemo, canManage:demoUserId ? b.isDemo===true && String(b.user)===String(demoUserId) : !b.isDemo });
async function intervalsForDay(slotId, date, demoUserId) {
  const rows=await visibleBlocks({ parkingSlot:slotId, startAt:{$lt:shiftDay(date,2)} },demoUserId);
  return rows.filter(b=>until(b)>+date).map(b=>({ kind:"BLOCKED", startMinute:Math.max(0,relativeMinutes(b.startAt,date)), endMinute:Number.isFinite(until(b))?Math.min(2880,relativeMinutes(new Date(until(b)),date)+(until(b)%60000!==0?1:0)):2880 })).filter(b=>b.startMinute<b.endMinute);
}
async function listBlocks(slotId,demoUserId,now=new Date()) {
  if(!mongoose.isValidObjectId(slotId))fail("Slot not found.",404);
  const rows=await visibleBlocks({ parkingSlot:slotId },demoUserId,now);
  return rows.filter(b=>until(b)>+now).sort((a,b)=>+new Date(a.startAt)-+new Date(b.startAt)).map(b=>publicBlock(b,demoUserId));
}
async function createBlock(slotId, body, actorId, demoSession, now=new Date()) {
  if(!mongoose.isValidObjectId(slotId))fail("Slot not found.",404);
  const demoUserId=demoSession?actorId:null;
  if(demoSession&&+demoSession.expiresAt<=+now)fail("Demo expired.",401);
  let interval;
  if(body?.mode==="now") interval={start:now,end:Infinity};
  else if(body?.mode==="scheduled"){
    const bookingDate=parseBookingDate(body.date);
    const re=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if(!bookingDate || typeof body.startTime!=="string" || typeof body.endTime!=="string" || !re.test(body.startTime) || !re.test(body.endTime))fail("Choose a valid date and start/end times.");
    interval=bounds({bookingDate,startTime:body.startTime,endTime:body.endTime});
    if(+interval.start < +now-60000) fail("Block start cannot be in the past.");
    if(demoSession && +interval.end>+demoSession.expiresAt)fail("Choose an end before the demo expires.");
  }else fail("Choose a block type.");
  // Demo indefinite blocks expire with the session, without blocking real inventory.
  const conflictEnd = interval.end===Infinity && demoSession ? +demoSession.expiresAt : +interval.end;
  return withLocks(["slot:"+String(slotId).toLowerCase()],async()=>{
    const slot=await ParkingSlot.findById(slotId);
    if(!slot)fail("Slot not found.",404);
    const bookingRows=await Booking.find({...visibleRecords(now),parkingSlot:slotId,status:"CONFIRMED"}).select("bookingDate startTime endTime checkedInAt checkedOutAt isDemo").lean();
    if(bookingRows.some(b=>{
      const range=bounds(b);
      return +range.start<conflictEnd && +range.end>+interval.start ||
        !b.isDemo && b.checkedInAt && !b.checkedOutAt && +interval.start<=+now;
    }))fail("Existing reservations or a vehicle conflict with this block. Choose another time.",409);
    if(slot.status==="OCCUPIED" && +interval.start<=+now)fail("Verify that the occupied slot is empty before blocking it.",409);
    const rows=await visibleBlocks({parkingSlot:slotId},demoUserId,now);
    if(rows.some(b=>+new Date(b.startAt)<conflictEnd&&until(b)>+interval.start))fail("This time overlaps an existing block.",409);
    const saved=await Block.create({parkingSlot:slotId,startAt:interval.start,endAt:interval.end===Infinity?null:interval.end,user:actorId,...(demoSession?{isDemo:true,demoExpiresAt:demoSession.expiresAt}:{})});
    return publicBlock(saved,demoUserId);
  });
}
async function removeBlock(slotId,blockId,demoUserId) {
  if(!mongoose.isValidObjectId(slotId)||!mongoose.isValidObjectId(blockId))fail("Block not found.",404);
  return withLocks(["slot:"+String(slotId).toLowerCase()],async()=>{
    const result=await Block.deleteOne({_id:blockId,parkingSlot:slotId,...owned(demoUserId)});
    if(!result.deletedCount)fail("Block not found or read-only.",404);
  });
}
module.exports={visibleBlocks,blockedDuring,intervalsForDay,listBlocks,createBlock,removeBlock,until};
