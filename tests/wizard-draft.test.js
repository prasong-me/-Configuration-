import test from "node:test";
import assert from "node:assert/strict";
import {readWizardDraft,writeWizardDraft,WIZARD_DRAFT_STORAGE_KEY} from "../apps/web/src/wizard-draft.js";

function memoryStorage(initial={}) {
  const values=new Map(Object.entries(initial));
  return {
    getItem(key){ return values.has(key)?values.get(key):null; },
    setItem(key,value){ values.set(key,String(value)); }
  };
}

test("wizard draft round-trips every persisted configuration value",()=>{
  const storage=memoryStorage();
  const values={
    language:"th",name:"Home",vpn:true,dns:false,malware:true,trackers:false,
    proxyServer:"proxy.example:8080",routingAction:"PROXY",proxyType:"SOCKS5",
    target:"surge",dnsProfiles:[{id:"one",servers:["1.1.1.1"],enabled:true}],
    applePayloads:{dns:false,vpn:true},blockedDomains:"ads.example",
    skipped:["source"]
  };
  assert.equal(writeWizardDraft(values,storage),true);
  assert.deepEqual(readWizardDraft(storage),values);
});

test("wizard draft safely ignores malformed or unsupported stored data",()=>{
  const storage=memoryStorage({[WIZARD_DRAFT_STORAGE_KEY]:"{not-json"});
  assert.deepEqual(readWizardDraft(storage),{});
  storage.setItem(WIZARD_DRAFT_STORAGE_KEY,JSON.stringify({version:2,values:{target:"surge"}}));
  assert.deepEqual(readWizardDraft(storage),{});
});

test("wizard draft handles unavailable storage without throwing",()=>{
  assert.equal(writeWizardDraft({target:"surge"},{getItem(){throw new Error("blocked")},setItem(){throw new Error("blocked")}}),false);
  assert.deepEqual(readWizardDraft({getItem(){throw new Error("blocked")}}),{});
});
