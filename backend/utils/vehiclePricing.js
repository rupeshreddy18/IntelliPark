const VEHICLE_TYPES = { CAR: { label: "Car", hourlyRate: 5 }, BIKE: { label: "Bike", hourlyRate: 2 } };
const validVehicle = type => typeof type === "string" && Object.hasOwn(VEHICLE_TYPES, type);
const typeOf = slot => validVehicle(slot?.vehicleType) ? slot.vehicleType : "CAR";
const rateFor = type => VEHICLE_TYPES[type]?.hourlyRate ?? VEHICLE_TYPES.CAR.hourlyRate;
const bookingRate = booking => Number.isFinite(booking.hourlyRate) && booking.hourlyRate > 0 ? booking.hourlyRate : rateFor(typeOf(booking));
module.exports = { VEHICLE_TYPES, validVehicle, typeOf, rateFor, bookingRate };
