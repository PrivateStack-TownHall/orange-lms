jest.mock("../src/services/reminder.service", () => ({ run: jest.fn() }));
const service = require("../src/services/reminder.service");
const start = require("../src/services/reminderScheduler");

describe("reminder scheduler", () => {
  afterEach(() => jest.useRealTimers());

  it("runs immediately and skips overlapping ticks", async () => {
    jest.useFakeTimers();
    let finish;
    service.run.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValue(0);
    const stop = start({ intervalMinutes: 1 });
    expect(service.run).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(60000);
    expect(service.run).toHaveBeenCalledTimes(1);
    finish();
    await jest.advanceTimersByTimeAsync(60000);
    expect(service.run).toHaveBeenCalledTimes(2);
    stop();
    await jest.advanceTimersByTimeAsync(60000);
    expect(service.run).toHaveBeenCalledTimes(2);
  });

  it("rejects invalid configuration", () => {
    expect(() => start({ intervalMinutes: 0 })).toThrow("Invalid REMINDER_INTERVAL_MINUTES");
    expect(() => start({ offsetMinutes: 900 })).toThrow("Invalid REMINDER_UTC_OFFSET_MINUTES");
  });
});
