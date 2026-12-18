const mockModels = {
  Class: { findAll: jest.fn() },
  ClassUser: { findAll: jest.fn() },
  User: { findAll: jest.fn() },
  Meeting: { findAll: jest.fn() },
  Task: { findAll: jest.fn() },
  TaskSubmission: { findAll: jest.fn() },
  MentorSubstitution: { findAll: jest.fn() },
  Notification: { create: jest.fn() },
  ReminderDelivery: { findOrCreate: jest.fn() },
  sequelize: { transaction: jest.fn() },
};
jest.mock("../src/models", () => mockModels);
const service = require("../src/services/reminder.service");
const now = new Date("2026-11-01T10:00:00Z");

describe("automatic reminders", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockModels.Class.findAll.mockResolvedValue([{ id: 1, MentorId: 2 }]);
    mockModels.ClassUser.findAll.mockResolvedValue([
      { ClassId: 1, UserId: 3, roleInClass: "Mentee" },
      { ClassId: 1, UserId: 4, roleInClass: "Mentee" },
      { ClassId: 1, UserId: 5, roleInClass: "Reviewer" },
      { ClassId: 1, UserId: 8, roleInClass: "Mentee" },
    ]);
    mockModels.User.findAll.mockResolvedValue([
      { id: 2, role: "Mentor" }, { id: 3, role: "Mentee" },
      { id: 4, role: "Mentee" }, { id: 5, role: "Reviewer" },
      { id: 6, role: "Mentor" }, { id: 7, role: "Mentor" },
    ]);
    mockModels.Meeting.findAll.mockResolvedValue([
      { id: 10, ClassId: 1, name: "HTML", meetingDate: now, startHour: "19:00:00" },
      { id: 11, ClassId: 1, name: "Past", meetingDate: now, startHour: "09:00:00" },
    ]);
    mockModels.Task.findAll.mockResolvedValue([{ id: 20, ClassId: 1, name: "Markup", dueDate: "2026-11-02T09:00:00Z" }]);
    mockModels.TaskSubmission.findAll.mockResolvedValueOnce([
      { id: 30, UserId: 3, Task: { id: 20, ClassId: 1, MeetingId: 10, name: "Markup" } },
    ]).mockResolvedValueOnce([{ TaskId: 20, UserId: 3 }]);
    mockModels.MentorSubstitution.findAll.mockResolvedValue([
      { ClassId: 1, MeetingId: 10, MentorId: 6 },
      { ClassId: 1, MeetingId: 99, MentorId: 7 },
    ]);
    mockModels.sequelize.transaction.mockImplementation((fn) => fn("transaction"));
    mockModels.ReminderDelivery.findOrCreate.mockResolvedValue([{}, true]);
  });

  it("delivers scoped reminders without notifying inactive users or submitted mentees", async () => {
    expect(await service.run(now)).toBe(8);
    const notifications = mockModels.Notification.create.mock.calls.map(([payload]) => payload);
    const recipients = (type) => notifications.filter((n) => n.type === type).map((n) => n.UserId).sort();
    expect(recipients("Meeting")).toEqual([2, 3, 4, 6]);
    expect(recipients("Task")).toEqual([4]);
    expect(recipients("Assessment")).toEqual([2, 5, 6]);
    expect(mockModels.Notification.create).toHaveBeenCalledWith(expect.objectContaining({ isRead: false }), { transaction: "transaction" });
  });

  it("does not deliver an already recorded reminder", async () => {
    mockModels.ReminderDelivery.findOrCreate.mockResolvedValue([{}, false]);
    expect(await service.run(now)).toBe(0);
    expect(mockModels.Notification.create).not.toHaveBeenCalled();
  });

  it("deduplicates overlapping class and meeting substitute assignments", async () => {
    mockModels.MentorSubstitution.findAll.mockResolvedValue([
      { ClassId: 1, MeetingId: null, MentorId: 6 },
      { ClassId: 1, MeetingId: 10, MentorId: 6 },
      { ClassId: 99, MeetingId: 10, MentorId: 7 },
    ]);
    expect(await service.run(now)).toBe(8);
    const notifications = mockModels.Notification.create.mock.calls.map(([payload]) => payload);
    expect(notifications.filter((n) => n.UserId === 6)).toHaveLength(2);
    expect(notifications.some((n) => n.UserId === 7)).toBe(false);
  });

  it("uses a single transaction for claim and notification and propagates failure", async () => {
    mockModels.Notification.create.mockRejectedValue(new Error("database failure"));
    await expect(service.deliver("meeting", "10:123", [3, 3], {})).rejects.toThrow("database failure");
    expect(mockModels.ReminderDelivery.findOrCreate).toHaveBeenCalledWith({ where: { key: "meeting:10:123:3" }, transaction: "transaction" });
  });

  it("converts meeting wall time using the configured offset", () => {
    expect(service.meetingStart({ meetingDate: now, startHour: "19:00" }, 420)).toBe(Date.parse("2026-11-01T12:00:00Z"));
    expect(service.meetingStart({ meetingDate: null, startHour: "19:00" }, 420)).toBeNaN();
  });

  it("skips inactive classes and rejects invalid offsets", async () => {
    mockModels.Class.findAll.mockResolvedValue([]);
    expect(await service.run(now)).toBe(0);
    expect(mockModels.Meeting.findAll).not.toHaveBeenCalled();
    await expect(service.run(now, NaN)).rejects.toThrow("Invalid REMINDER_UTC_OFFSET_MINUTES");
  });
});
