const ReminderService = require("./reminder.service");

function startReminderScheduler({ intervalMinutes = 15, offsetMinutes = 420 } = {}) {
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440) {
    throw new Error("Invalid REMINDER_INTERVAL_MINUTES");
  }
  if (!Number.isInteger(offsetMinutes) || Math.abs(offsetMinutes) > 840) {
    throw new Error("Invalid REMINDER_UTC_OFFSET_MINUTES");
  }
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await ReminderService.run(new Date(), offsetMinutes);
    } catch (error) {
      console.error("[Reminder] failed:", error.message);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, intervalMinutes * 60000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}

module.exports = startReminderScheduler;
