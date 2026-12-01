const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { TextEncoder } = require("node:util");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "publish-proposal.js"), "utf8");

function setup(responses) {
  const calls = [];
  const context = {
    window: {},
    TextEncoder,
    crypto: { randomUUID: () => "test-id" },
    btoa: value => Buffer.from(value, "binary").toString("base64"),
    fetch: async (url, options) => {
      calls.push({ url, options });
      const response = responses.shift();
      assert.ok(response, "Unexpected request: " + url);
      return { ok: response.status < 400, status: response.status, json: async () => response.data };
    }
  };
  vm.runInNewContext(source, context);
  return { propose: context.window.proposeSiteUpdate, calls };
}

test("creates a proposal from the main commit without changing main", async () => {
  const { propose, calls } = setup([
    { status: 200, data: { object: { sha: "commit-sha" } } },
    { status: 200, data: { sha: "file-sha" } },
    { status: 201, data: {} },
    { status: 200, data: {} },
    { status: 201, data: { number: 42 } }
  ]);
  const result = await propose("token", "ballot: café");
  assert.equal(result, "https://github.com/bowser78953/votingsrp/pull/42");
  assert.match(calls[1].url, /\?ref=commit-sha$/);
  assert.deepEqual(JSON.parse(calls[2].options.body), {
    ref: "refs/heads/admin-update-test-id", sha: "commit-sha"
  });
  const update = JSON.parse(calls[3].options.body);
  assert.equal(update.branch, "admin-update-test-id");
  assert.equal(update.sha, "file-sha");
  assert.equal(Buffer.from(update.content, "base64").toString("utf8"), "ballot: café");
  const pull = JSON.parse(calls[4].options.body);
  assert.equal(pull.head, update.branch);
  assert.equal(pull.base, "main");
});

test("reports a failed pull request and identifies the existing branch", async () => {
  const { propose, calls } = setup([
    { status: 200, data: { object: { sha: "commit-sha" } } },
    { status: 200, data: { sha: "file-sha" } },
    { status: 201, data: {} },
    { status: 200, data: {} },
    { status: 403, data: {} }
  ]);
  await assert.rejects(propose("token", "content"), /Creating the pull request failed \(HTTP 403\).*admin-update-test-id/);
  assert.equal(calls.length, 5);
});

test("does not create a branch when reading main fails", async () => {
  const { propose, calls } = setup([{ status: 403, data: {} }]);
  await assert.rejects(propose("token", "content"), /Reading main failed \(HTTP 403\)/);
  assert.equal(calls.length, 1);
});
