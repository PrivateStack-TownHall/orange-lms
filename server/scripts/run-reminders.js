const { sequelize } = require("../src/models");
const ReminderService = require("../src/services/reminder.service");

async function main() {
  try {
    const sent = await ReminderService.run(new Date(), Number(process.env.REMINDER_UTC_OFFSET_MINUTES || 420));
    console.log(`[Reminder] delivered ${sent} notifications.`);
  } catch (error) {
    console.error("[Reminder] failed:", error.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

main();
