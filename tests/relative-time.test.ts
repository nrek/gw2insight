import assert from "node:assert/strict";
import test from "node:test";
import { formatTimeAgo } from "../lib/relative-time";

test("historical checks display their age rather than a UTC timestamp", () => {
  const now = Date.parse("2026-12-08T03:00:00Z");
  assert.equal(formatTimeAgo("2026-12-08T02:59:01Z", now), "just now");
  assert.equal(formatTimeAgo("2026-12-08T03:00:01Z", now), "just now");
  assert.equal(formatTimeAgo("2026-12-08T02:59:00Z", now), "1m ago");
  assert.equal(formatTimeAgo("2026-12-08T02:00:00Z", now), "1h ago");
  assert.equal(formatTimeAgo("2026-12-08T01:20:00Z", now), "1h 40m ago");
  assert.equal(formatTimeAgo("2026-12-07T01:00:00Z", now), "1d 2h ago");
  assert.equal(formatTimeAgo("unparseable", now), null);
});
