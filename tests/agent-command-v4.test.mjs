import test from "node:test";import assert from "node:assert/strict";
import {interpret,validBrief,ROLES} from "../agent-command-v4-policy.mjs";
const today="2026-12-16";
test("reported request with date and multiple goals",()=>{
 const p=interpret("tiếp theo từ ngày 23/12 trở đi, nghiên cứu phải xu hướng, trend, nội dung và poster phải bắt mắt thu hút người xem fb, đảm bảo tăng tương tác",today);
 assert.equal(p.status,"plan");assert.equal(p.brief.startDate,"2026-12-23");assert.equal(p.brief.days,7);
 assert.deepEqual(p.brief.goals,["research","engagement","calendar","caption","poster"]);assert.ok(p.roles.includes("marketing"));assert.ok(validBrief(p.brief));
});
test("explicit duration and date",()=>{const p=interpret("Lập kế hoạch nội dung từ 23/12/2026 trong 14 ngày",today);assert.equal(p.brief.days,14);assert.equal(p.brief.startDate,"2026-12-23")});
test("year rollover and invalid date",()=>{assert.equal(interpret("Lịch nội dung 2/1",today).brief.startDate,"2027-01-02");assert.equal(interpret("Lịch nội dung 31/2",today).status,"clarify")});
test("reject unsafe data and live writes",()=>{for(const x of ["Poster OTP 123456","Nội dung https://example.com","Lập kế hoạch và đăng ngay","Nội dung CCCD","Nội dung 0987654321","Sửa lỗi production"])assert.equal(interpret(x,today).status,"blocked",x)});
test("multiple workstreams and 14 roles",()=>{const p=interpret("Nghiên cứu xu hướng, nội dung, chăm sóc, bán hàng, lỗi hệ thống, kiểm toán, tương tác",today);assert.deepEqual(p.roles,ROLES)});
test("no invented meaning",()=>{for(const x of ["Hello","Nội dung 123","Poster từ 23/12 đến 24/12","Lịch nội dung 31 ngày"])assert.equal(interpret(x,today).status,"clarify")});
test("strict payload",()=>{const b=interpret("Lập kế hoạch nội dung",today).brief;assert.ok(validBrief(b));for(const x of [{...b,raw:"secret"},{...b,days:31},{...b,goals:["calendar","calendar"]},{...b,startDate:"2026-02-30"},{...b,product:"arbitrary"}])assert.equal(validBrief(x),false)});
