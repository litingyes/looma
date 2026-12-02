import { demoInbox, demoItems } from "@/lib/demo-data";
import type { InboxJob, ItemDetail } from "@/lib/types";

interface DemoStore {
  items: ItemDetail[];
  inbox: InboxJob[];
}

const state: DemoStore = {
  items: structuredClone(demoItems),
  inbox: structuredClone(demoInbox),
};

export function demoStore(): DemoStore {
  return state;
}

export function resetDemoStore() {
  state.items = structuredClone(demoItems);
  state.inbox = structuredClone(demoInbox);
}
