const app = require("./src/app");
const { sequelize } = require("./src/models"); // import index.js dari models
const startReminderScheduler = require("./src/services/reminderScheduler");

const PORT = process.env.PORT || 5000;

(async () => {
  try {
    // Test koneksi database
    await sequelize.authenticate();
    console.log("Database connected successfully.");

    // Jalankan server
    app.listen(PORT, () => {
      console.log(`Server is running on http://localhost:${PORT}`);
      if (process.env.REMINDER_ENABLED === "true") {
        try {
          startReminderScheduler({
            intervalMinutes: Number(process.env.REMINDER_INTERVAL_MINUTES || 15),
            offsetMinutes: Number(process.env.REMINDER_UTC_OFFSET_MINUTES || 420),
          });
        } catch (error) {
          console.error("[Reminder] scheduler not started:", error.message);
        }
      }
    });
  } catch (error) {
    console.error("Unable to connect to the database:", error);
  }
})();
