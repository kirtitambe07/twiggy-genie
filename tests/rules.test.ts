import test from "node:test";
import assert from "node:assert/strict";
import * as r from "../lib/rules";

const user: r.User = { id: "u1", diet: "veg", allergens: ["peanut"], city: "Pune", lat: 18.5, lng: 73.8, budget: 500 };
const rest: r.Restaurant = { id: "R1", city: "Pune", lat: 18.5, lng: 73.8, is_open: true, open_hours: "18:00-02:00" };
const dish: r.Dish = { id: "D1", restaurant_id: "R1", name: "Paneer", veg_type: "veg", jain_friendly: false, allergens: [], price: 300, prep_minutes: 20 };
const at = (ist: string) => new Date(`2026-12-26T${ist}:00+05:30`);

test("blocks allergens in any spelling", () => {
  assert.equal(r.violations(user, { ...dish, allergens: ["Peanuts"] }).length, 1);
});
test("respects diets", () => {
  assert.equal(r.dietOk("veg", { ...dish, veg_type: "egg" }), false);
  assert.equal(r.dietOk("jain", dish), false);
  assert.equal(r.dietOk("eggetarian", { ...dish, veg_type: "egg" }), true);
});
test("handles opening hours past midnight", () => {
  assert.equal(r.isOpen(rest, at("01:00")), true);
  assert.equal(r.isOpen(rest, at("13:00")), false);
  assert.equal(r.isOpen({ ...rest, is_open: false }, at("20:00")), false);
});
test("a changed cart invalidates the confirmation", () => {
  const c = r.newConfirmation(user, [{ dish, qty: 1 }]);
  assert.equal(r.confirmationError(c, user, [{ dish, qty: 1 }]), null);
  assert.match(r.confirmationError(c, user, [{ dish, qty: 2 }])!, /cart changed/);
  assert.match(r.confirmationError(c, { ...user, id: "u2" }, [{ dish, qty: 1 }])!, /invalid/);
});
test("orders above 2000 need a second yes", () => {
  const lines = [{ dish, qty: 7 }];
  const c = r.newConfirmation(user, lines);
  assert.match(r.confirmationError(c, user, lines)!, /2000/);
  assert.equal(r.confirmationError(c, user, lines, true), null);
});
