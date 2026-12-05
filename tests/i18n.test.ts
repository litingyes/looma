import assert from "node:assert/strict";
import test from "node:test";
import { en, type MessageKey } from "../src/lib/i18n/messages/en.ts";
import { zhCN } from "../src/lib/i18n/messages/zh-CN.ts";
import type { MessageValue } from "../src/lib/i18n/messages/types.ts";
import {
  DEFAULT_LOCALE,
  isLocale,
  readLocaleCookie,
  resolveLocale,
  type Locale,
} from "../src/lib/i18n/config.ts";
import { translate } from "../src/lib/i18n/translate.ts";
import {
  docsLocaleFromPath,
  docsPath,
  docsSlugFromPath,
  docsSwitchPath,
  isDocsPath,
} from "../src/lib/docs-routes.ts";
import { formatNumber } from "../src/lib/format.ts";

function valuesOf(messages: Record<string, MessageValue>): string[] {
  return Object.values(messages).flatMap((value) =>
    typeof value === "string" ? [value] : [value.one, value.other],
  );
}

test("english and simplified chinese dictionaries have identical keys", () => {
  assert.deepEqual(Object.keys(zhCN).sort(), Object.keys(en).sort());
});

test("english messages contain no CJK characters", () => {
  const cjk = /[\u3400-\u9fff]/;
  for (const value of valuesOf(en)) {
    assert.equal(cjk.test(value), false, `English message contains CJK: ${value}`);
  }
});

test("translator interpolates values", () => {
  assert.equal(translate("en", "common.welcome", { name: "Looma" }), "Welcome to Looma");
  assert.equal(translate("zh-CN", "common.welcome", { name: "Looma" }), "欢迎使用 Looma");
  assert.equal(translate("en", "inbox.lastUpdated", { time: "just now" }), "Last updated just now");
});

test("translator selects english plural forms and chinese other form", () => {
  assert.equal(translate("en", "search.results", { count: 0 }), "0 results");
  assert.equal(translate("en", "search.results", { count: 1 }), "1 result");
  assert.equal(translate("en", "search.results", { count: 2 }), "2 results");
  assert.equal(translate("zh-CN", "search.results", { count: 1 }), "1 条结果");
  assert.equal(translate("zh-CN", "search.results", { count: 2 }), "2 条结果");
});

test("library and character counts use english plural forms", () => {
  assert.equal(translate("en", "library.count", { count: 1 }), "1 item");
  assert.equal(translate("en", "library.count", { count: 3 }), "3 items");
  assert.equal(translate("en", "item.chars", { count: 1 }), "1 char · Markdown");
  assert.equal(translate("en", "item.chars", { count: "1,234" }), "1,234 chars · Markdown");
});

test("translator falls back to english for an unknown runtime locale", () => {
  assert.equal(translate("fr" as Locale, "common.save"), en["common.save"]);
});

test("locale resolution defaults to english for missing or invalid values", () => {
  assert.equal(DEFAULT_LOCALE, "en");
  assert.equal(resolveLocale(undefined), "en");
  assert.equal(resolveLocale("fr"), "en");
  assert.equal(resolveLocale("zh-CN"), "zh-CN");
  assert.equal(resolveLocale("en"), "en");
  assert.equal(isLocale("zh-CN"), true);
  assert.equal(isLocale("zh"), false);
});

test("locale cookie parsing accepts only supported values", () => {
  assert.equal(readLocaleCookie("looma-locale=zh-CN"), "zh-CN");
  assert.equal(readLocaleCookie("a=b; looma-locale=en; c=d"), "en");
  assert.equal(readLocaleCookie("looma-locale=fr"), undefined);
  assert.equal(readLocaleCookie("looma-locale="), undefined);
  assert.equal(readLocaleCookie(""), undefined);
});

test("docs paths map locale to english and chinese trees", () => {
  assert.equal(docsPath("en"), "/docs");
  assert.equal(docsPath("en", "api"), "/docs/api");
  assert.equal(docsPath("zh-CN"), "/zh/docs");
  assert.equal(docsPath("zh-CN", "api"), "/zh/docs/api");
});

test("docs path detection handles index, slugs and trailing slashes", () => {
  assert.equal(docsLocaleFromPath("/docs"), "en");
  assert.equal(docsLocaleFromPath("/docs/"), "en");
  assert.equal(docsLocaleFromPath("/docs/api"), "en");
  assert.equal(docsLocaleFromPath("/zh/docs"), "zh-CN");
  assert.equal(docsLocaleFromPath("/zh/docs/"), "zh-CN");
  assert.equal(docsLocaleFromPath("/zh/docs/api"), "zh-CN");
  assert.equal(docsLocaleFromPath("/inbox"), undefined);
  assert.equal(docsLocaleFromPath("/docs-api"), undefined);
  assert.equal(isDocsPath("/docs/api"), true);
  assert.equal(isDocsPath("/inbox"), false);
});

test("docs slug and switch helpers preserve the current page", () => {
  assert.equal(docsSlugFromPath("/docs"), undefined);
  assert.equal(docsSlugFromPath("/docs/api"), "api");
  assert.equal(docsSlugFromPath("/zh/docs/api"), "api");
  assert.equal(docsSwitchPath("/docs/api", "zh-CN"), "/zh/docs/api");
  assert.equal(docsSwitchPath("/zh/docs/api", "en"), "/docs/api");
  assert.equal(docsSwitchPath("/docs", "zh-CN"), "/zh/docs");
  assert.equal(docsSwitchPath("/zh/docs", "en"), "/docs");
});

test("numbers use the selected locale grouping", () => {
  assert.equal(formatNumber(1234, "en"), "1,234");
  assert.equal(formatNumber(1234, "zh-CN"), "1,234");
});

test("every key can be translated in both locales", () => {
  for (const key of Object.keys(en) as MessageKey[]) {
    assert.equal(typeof translate("en", key), "string");
    assert.equal(typeof translate("zh-CN", key), "string");
  }
});
