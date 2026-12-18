const { Op } = require("sequelize");
const {
  Class, ClassUser, User, Meeting, Task, TaskSubmission,
  MentorSubstitution, Notification, ReminderDelivery, sequelize,
} = require("../models");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const pendingStatuses = ["Submitted", "Late", "Under Review"];

class ReminderService {
  static meetingStart(meeting, offsetMinutes) {
    if (!meeting.meetingDate || !Number.isFinite(new Date(meeting.meetingDate).getTime())) return NaN;
    const date = new Date(meeting.meetingDate).toISOString().slice(0, 10);
    const time = String(meeting.startHour || "");
    if (!/^\d{2}:\d{2}(:\d{2})?$/.test(time)) return NaN;
    return Date.parse(`${date}T${time.length === 5 ? time + ":00" : time}Z`) - offsetMinutes * 60000;
  }

  static async deliver(kind, eventKey, userIds, payload) {
    let sent = 0;
    for (const UserId of new Set(userIds.filter(Boolean))) {
      const created = await sequelize.transaction(async (transaction) => {
        const [, fresh] = await ReminderDelivery.findOrCreate({
          where: { key: `${kind}:${eventKey}:${UserId}` },
          transaction,
        });
        if (!fresh) return false;
        await Notification.create({ ...payload, UserId, isRead: false }, { transaction });
        return true;
      });
      if (created) sent++;
    }
    return sent;
  }

  static async run(now = new Date(), offsetMinutes = 420) {
    if (!Number.isInteger(offsetMinutes) || Math.abs(offsetMinutes) > 840) {
      throw new Error("Invalid REMINDER_UTC_OFFSET_MINUTES");
    }
    const end = new Date(now.getTime() + DAY);
    const cutoff = new Date(now.getTime() - 48 * HOUR);
    const classes = await Class.findAll({
      where: { status: "Active" },
      attributes: ["id", "MentorId"],
      raw: true,
    });
    if (!classes.length) return 0;
    const classIds = classes.map((cls) => cls.id);
    const [members, meetings, tasks, pending, substitutes] = await Promise.all([
      ClassUser.findAll({
        where: { ClassId: classIds, status: "Active", roleInClass: ["Mentee", "Reviewer"] },
        attributes: ["ClassId", "UserId", "roleInClass"],
        raw: true,
      }),
      Meeting.findAll({
        where: { ClassId: classIds, meetingDate: { [Op.between]: [new Date(now.getTime() - DAY), new Date(end.getTime() + DAY)] } },
        attributes: ["id", "ClassId", "name", "meetingDate", "startHour"],
        raw: true,
      }),
      Task.findAll({
        where: { ClassId: classIds, status: "Published", dueDate: { [Op.gt]: now, [Op.lte]: end } },
        attributes: ["id", "ClassId", "name", "dueDate"],
        raw: true,
      }),
      TaskSubmission.findAll({
        where: { status: pendingStatuses, submittedAt: { [Op.lte]: cutoff } },
        attributes: ["id", "TaskId", "UserId"],
        include: [{ model: Task, required: true, where: { ClassId: classIds, status: "Published" }, attributes: ["id", "ClassId", "MeetingId", "name"] }],
      }),
      MentorSubstitution.findAll({
        where: { ClassId: classIds, status: "Active", startAt: { [Op.lte]: now }, [Op.or]: [{ endAt: null }, { endAt: { [Op.gte]: now } }] },
        attributes: ["ClassId", "MeetingId", "MentorId"],
        raw: true,
      }),
    ]);
    const activeUsers = await User.findAll({
      where: { id: [...new Set([...members.map((m) => m.UserId), ...classes.map((c) => c.MentorId), ...substitutes.map((s) => s.MentorId)].filter(Boolean))], isActive: true },
      attributes: ["id", "role"],
      raw: true,
    });
    const roles = new Map(activeUsers.map((user) => [user.id, user.role]));
    const ownerMentors = new Map(classes.map((cls) => [cls.id, cls.MentorId]));
    const membersByRole = new Map();
    for (const member of members) {
      if (roles.get(member.UserId) !== member.roleInClass) continue;
      const key = `${member.ClassId}:${member.roleInClass}`;
      if (!membersByRole.has(key)) membersByRole.set(key, new Set());
      membersByRole.get(key).add(member.UserId);
    }
    const substitutesByScope = new Map();
    for (const substitute of substitutes) {
      if (roles.get(substitute.MentorId) !== "Mentor") continue;
      const key = `${substitute.ClassId}:${substitute.MeetingId || "all"}`;
      if (!substitutesByScope.has(key)) substitutesByScope.set(key, new Set());
      substitutesByScope.get(key).add(substitute.MentorId);
    }
    const memberIds = (ClassId, role) => [...(membersByRole.get(`${ClassId}:${role}`) || [])];
    const mentorIds = (ClassId, MeetingId) => [
      ownerMentors.get(ClassId),
      ...(substitutesByScope.get(`${ClassId}:all`) || []),
      ...(substitutesByScope.get(`${ClassId}:${MeetingId}`) || []),
    ].filter((id) => roles.get(id) === "Mentor");

    const submitted = tasks.length ? await TaskSubmission.findAll({
      where: { TaskId: tasks.map((task) => task.id) },
      attributes: ["TaskId", "UserId"],
      raw: true,
    }) : [];
    const submittedKeys = new Set(submitted.map((s) => `${s.TaskId}:${s.UserId}`));
    let sent = 0;
    for (const meeting of meetings) {
      const start = this.meetingStart(meeting, offsetMinutes);
      if (!(start > now.getTime() && start <= end.getTime())) continue;
      sent += await this.deliver("meeting", `${meeting.id}:${start}`, [
        ...memberIds(meeting.ClassId, "Mentee"), ...mentorIds(meeting.ClassId, meeting.id),
      ], {
        type: "Meeting", title: "Upcoming meeting reminder",
        message: `Meeting "${meeting.name}" starts within 24 hours.`,
        relatedType: "Meeting", relatedId: meeting.id, ClassId: meeting.ClassId,
      });
    }
    for (const task of tasks) {
      const recipients = memberIds(task.ClassId, "Mentee").filter((id) => !submittedKeys.has(`${task.id}:${id}`));
      sent += await this.deliver("deadline", `${task.id}:${new Date(task.dueDate).getTime()}`, recipients, {
        type: "Task", title: "Task deadline reminder",
        message: `Task "${task.name}" is due within 24 hours.`,
        relatedType: "Task", relatedId: task.id, ClassId: task.ClassId,
      });
    }
    for (const submission of pending) {
      const task = submission.Task;
      if (!membersByRole.get(`${task.ClassId}:Mentee`)?.has(submission.UserId)) continue;
      sent += await this.deliver("grading", submission.id, [
        ...mentorIds(task.ClassId, task.MeetingId), ...memberIds(task.ClassId, "Reviewer"),
      ], {
        type: "Assessment", title: "Pending assessment reminder",
        message: `A submission for "${task.name}" has been awaiting grading for at least 48 hours.`,
        relatedType: "TaskSubmission", relatedId: submission.id, ClassId: task.ClassId,
      });
    }
    return sent;
  }
}

module.exports = ReminderService;
