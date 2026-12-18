jest.mock("../src/helpers", () => ({ logAudit: jest.fn() }));
const provider = require("../src/services/aiProvider.service");
const originalEnv = process.env;
const originalFetch = global.fetch;
beforeEach(() => {
  process.env = { ...originalEnv, AI_ENABLED: "true", OPENAI_API_KEY: "dummy", AI_MODEL: "dummy-model" };
  global.fetch = jest.fn();
});
afterEach(() => {
  process.env = originalEnv;
  global.fetch = originalFetch;
});
test("disabled provider makes no outbound request", async () => {
  process.env.AI_ENABLED = "false";
  await expect(provider.generate("task", "draft", {}, { id: 1 })).rejects.toMatchObject({ status: 503 });
  expect(fetch).not.toHaveBeenCalled();
});
test("validates provider output and disables response storage", async () => {
  fetch.mockResolvedValue({ ok: true, json: async () => ({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: '{"name":"HTML"}' }] }] }) });
  await expect(provider.generate("task", "draft", { topic: "HTML" }, { id: 2 })).resolves.toEqual({ name: "HTML" });
  const body = JSON.parse(fetch.mock.calls[0][1].body);
  expect(body).toMatchObject({ store: false, max_output_tokens: 2000 });
  expect(body.input).toBe('{"topic":"HTML"}');
});
test("provider errors are sanitized", async () => {
  fetch.mockRejectedValue(new Error("secret details"));
  await expect(provider.generate("task", "draft", {}, { id: 3 })).rejects.toMatchObject({ status: 502, message: "AI provider could not generate a response" });
});

test("Swagger documents AI generation failures", () => {
  const openapi = require("../src/docs/openapi");
  for (const path of ["/ai/meetings/{id}/task-draft", "/ai/tasks/{id}/rubric-draft"]) {
    const operation = openapi.paths[path].post;
    expect(operation.tags).toEqual(["AI Assistance"]);
    for (const status of [429, 502, 503]) {
      expect(operation.responses[status].content["application/json"].schema).toEqual({
        $ref: "#/components/schemas/ErrorResponse",
      });
    }
  }
});
