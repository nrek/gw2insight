import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Coins } from "../components/coins";

test("coin values always render gold, silver, and copper game icons", () => {
  const html = renderToStaticMarkup(<Coins copper={101} />);
  assert.match(html, /\/coins\/gold\.png/);
  assert.match(html, /\/coins\/silver\.png/);
  assert.match(html, /\/coins\/copper\.png/);
  assert.match(html, /aria-label="0 gold, 1 silver, 1 copper"/);
});
