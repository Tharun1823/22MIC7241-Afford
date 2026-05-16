// vehicle_maintenace_scheduler/scheduler.js
// Scheduler for vehicle maintenance reminders with log lifecycle instrumentation.

const schedule = require('node-schedule');
const { Log } = require('../logging_middleware');

async function executeReminder(vehicleId, dateTime, task) {
  try {
    await Log('backend', 'info', 'cron_job', `maintenance reminder triggered for vehicle=${vehicleId} task=${task}`);
    await Log('backend', 'debug', 'cron_job', `reminder details vehicle=${vehicleId} scheduledAt=${dateTime}`);
  } catch (error) {
    await Log('backend', 'error', 'cron_job', `failed to execute reminder for vehicle=${vehicleId}: ${error.message}`);
  }
}

function scheduleMaintenanceReminder(vehicleId, dateTime, task) {
  Log('backend', 'debug', 'cron_job', `scheduling reminder for vehicle=${vehicleId} at=${dateTime} task=${task}`);

  return schedule.scheduleJob(dateTime, () => {
    executeReminder(vehicleId, dateTime, task).catch((err) => {
      console.error('Reminder job error:', err);
    });
  });
}

module.exports = {
  scheduleMaintenanceReminder,
};
