import { demoInbox, demoItems } from "@/lib/demo-data";
import type { InboxJob, ItemDetail } from "@/lib/types";
import type { StoredProposal } from "../proposals/types";

export interface DemoCollection {
  id: string;
  name: string;
  description: string | null;
  createdAt: number;
  updatedAt: number;
}

interface DemoStore {
  items: ItemDetail[];
  inbox: InboxJob[];
  collections: DemoCollection[];
  proposals: StoredProposal[];
}

function seed(): DemoStore {
  const collections: DemoCollection[] = [];
  const byName = new Map<string, DemoCollection>();
  const createdAt = demoItems[0]?.createdAt ?? Date.now();

  for (const item of demoItems) {
    if (!item.collection || byName.has(item.collection)) continue;
    const collection: DemoCollection = {
      id: `col_demo_${collections.length + 1}`,
      name: item.collection,
      description: null,
      createdAt,
      updatedAt: createdAt,
    };
    collections.push(collection);
    byName.set(collection.name, collection);
  }

  const items = demoItems.map((item) => ({
    ...item,
    collectionId: item.collection ? byName.get(item.collection)?.id : undefined,
  }));

  return {
    items: structuredClone(items),
    inbox: structuredClone(demoInbox),
    collections: structuredClone(collections),
    proposals: [],
  };
}

const state: DemoStore = seed();

export function demoStore(): DemoStore {
  return state;
}

export function resetDemoStore() {
  const next = seed();
  state.items = next.items;
  state.inbox = next.inbox;
  state.collections = next.collections;
  state.proposals = next.proposals;
}

export function findDemoCollection(name: string): DemoCollection | undefined {
  return demoStore().collections.find((collection) => collection.name === name);
}

export function ensureDemoCollection(name: string): DemoCollection {
  const store = demoStore();
  const normalized = name.trim() || "Inbox";
  const existing = store.collections.find((collection) => collection.name === normalized);
  if (existing) return existing;

  const now = Date.now();
  const collection: DemoCollection = {
    id: `col_demo_${crypto.randomUUID().replace(/-/g, "")}`,
    name: normalized,
    description: null,
    createdAt: now,
    updatedAt: now,
  };
  store.collections = [...store.collections, collection];
  return collection;
}
