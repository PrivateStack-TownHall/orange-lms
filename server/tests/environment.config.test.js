const path = require("path");

describe("environment configuration", () => {
  const original = process.env;
  beforeEach(() => {
    jest.resetModules();
    process.env = { ...original };
    delete process.env.ENV_LOCAL;
  });
  afterEach(() => {
    process.env = original;
    jest.dontMock("dotenv");
  });

  it.each([
    ["development", false, [".env.development", ".env"]],
    ["development", true, [".env.local", ".env.development", ".env"]],
    ["test", false, [".env.test"]],
    ["production", false, [".env.production"]],
  ])("selects %s files (local=%s)", (environment, local, expected) => {
    process.env.NODE_ENV = environment;
    if (local) process.env.ENV_LOCAL = "true";
    const mockLoad = jest.fn();
    jest.doMock("dotenv", () => ({ config: mockLoad }));
    require("../src/config/config");
    const options = mockLoad.mock.calls[0][0];
    expect(options.path.map((file) => path.basename(file))).toEqual(expected);
    expect(options.override).not.toBe(true);
    expect(options.path.every((file) => path.dirname(file) === path.resolve(__dirname, ".."))).toBe(true);
  });

  it("rejects unsupported environments", () => {
    process.env.NODE_ENV = "unknown";
    expect(() => require("../src/config/config")).toThrow("Unsupported NODE_ENV");
  });

  it("has no duplicate database script definitions", () => {
    const fs = require("fs");
    const source = fs.readFileSync(path.resolve(__dirname, "../package.json"), "utf8");
    for (const name of ["db:create", "db:migrate", "db:seed", "db:seed:undo"]) {
      expect(source.match(new RegExp(`"${name}"\\s*:`, "g"))).toHaveLength(1);
    }
  });
});
