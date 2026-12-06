import {test} from "node:test";
import assert from "node:assert/strict";
import {makeFreeConfig,freeState,fingerprint,pauseUntil,FREE_WINDOW_MS,SHADOW_RESERVE_VND} from "./backend/provider/free-first.mjs";
const now=Date.parse("2026-12-06T00:00:00Z"),key="a".repeat(64),config=makeFreeConfig(key,now);
test("Free-only config does not assert paid hard cap",()=>{assert.equal(config.hardCapVerified,false);assert.equal(freeState(config,key,now).ceiling,SHADOW_RESERVE_VND);});
test("expired and altered attestation denied",()=>{assert(!freeState(config,key,now+FREE_WINDOW_MS).ok);assert(!freeState({...config,freeTierAttested:false},key,now).ok);assert(!freeState({...config,retentionAttested:false},key,now).ok);assert(!freeState({...config,noUpgrade:false},key,now).ok);assert(!freeState({...config,verifiedUntil:new Date(now+2*FREE_WINDOW_MS).toISOString()},key,now).ok);});
test("paid config and changed key denied",()=>{assert(!freeState({hardCapVerified:true},key,now).ok);assert(!freeState(config,"b".repeat(64),now).ok);});
test("same fingerprint for same key",async()=>{assert.equal(await fingerprint(""),"");assert.equal(await fingerprint("test"),await fingerprint("test"));assert.notEqual(await fingerprint("test"),await fingerprint("other"));});
test("429 pause and billing error pause",()=>{const until=pauseUntil(429,"120",now);assert.equal(until,new Date(now+120000).toISOString());assert(!freeState({...config,blockedUntil:until},key,now).ok);assert(freeState({...config,blockedUntil:until},key,now+121000).ok);assert.equal(pauseUntil(402,null,now),new Date(now+FREE_WINDOW_MS).toISOString());assert.equal(pauseUntil(500,null,now),null);});
