const mockModels = {
  User: { findAll: jest.fn() },
  Class: { findAll: jest.fn() },
  Meeting: {},
  Task: {},
  TaskSubmission: { findAll: jest.fn() },
  AssessmentResult: {},
  Attendance: { findAll: jest.fn() },
  ClassUser: {},
};

jest.mock("../src/models", () => mockModels);

const ReportsService = require("../src/services/reports.service");

describe("ReportsService.getDashboard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockModels.Class.findAll.mockResolvedValue([]);
    mockModels.User.findAll.mockResolvedValue([]);
    mockModels.TaskSubmission.findAll.mockResolvedValue([]);
    mockModels.Attendance.findAll.mockResolvedValue([]);
  });

  it("locks Mentor analytics to the mentor's own classes", async () => {
    const result = await ReportsService.getDashboard(
      { MentorId: 99, ClassId: 3, status: "Active" },
      { id: 7, role: "Mentor" },
    );

    expect(mockModels.Class.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 3, MentorId: 7, status: "Active" }),
    }));
    expect(mockModels.User.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: [7] },
    }));
    expect(result).toMatchObject({
      scope: "Mentor",
      filters: { ClassId: 3, MentorId: 7, status: "Active" },
      stats: { taskCompletionRate: 0, avgAttendance: 0, avgAssessmentScore: 0 },
    });
    expect(mockModels.TaskSubmission.findAll).not.toHaveBeenCalled();
    expect(mockModels.Attendance.findAll).not.toHaveBeenCalled();
  });

  it("applies a date range to meeting, submission, and attendance queries", async () => {
    mockModels.Class.findAll.mockResolvedValue([{ id: 3 }]);
    await ReportsService.getDashboard(
      { startDate: "2026-01-01", endDate: "2026-01-31" },
      { id: 1, role: "Admin" },
    );

    const classQuery = mockModels.Class.findAll.mock.calls[0][0];
    const meetingInclude = classQuery.include.find((item) => item.as === "meetings");

    expect(meetingInclude.where.meetingDate).toBeDefined();
    expect(mockModels.TaskSubmission.findAll.mock.calls[0][0].where.submittedAt).toBeDefined();
    expect(mockModels.Attendance.findAll.mock.calls[0][0].where.createdAt).toBeDefined();
    expect(mockModels.TaskSubmission.findAll.mock.calls[0][0].include[0].where).toEqual({ ClassId: [3] });
    expect(mockModels.Attendance.findAll.mock.calls[0][0].include[0].where).toEqual({ ClassId: [3] });
    const { Op } = require("sequelize");
    expect(meetingInclude.where.meetingDate[Op.between][1].toISOString()).toBe("2026-01-31T23:59:59.999Z");
  });

  it("groups performance by class and mentee without mixing records", async () => {
    mockModels.Class.findAll.mockResolvedValue([
      { id: 1, name: "A", MentorId: 7, tasks: [{ id: 10 }], mentees: [{ id: 3, name: "A student" }] },
      { id: 2, name: "B", MentorId: 8, tasks: [{ id: 20 }], mentees: [{ id: 4, name: "B student" }] },
    ]);
    mockModels.TaskSubmission.findAll.mockResolvedValue([{ UserId: 3, TaskId: 10, status: "Graded", Task: { ClassId: 1 }, AssessmentResult: { finalScore: 89.5 } }]);
    mockModels.Attendance.findAll.mockResolvedValue([
      { UserId: 3, Meeting: { ClassId: 1 }, status: "Present" },
      { UserId: 4, Meeting: { ClassId: 2 }, status: "Absent" },
    ]);
    const result = await ReportsService.getDashboard({}, { role: "Admin", id: 1 });
    expect(result.classPerformance).toMatchObject([{ id: 1, attendance: 100, tasks: 100, avgScore: 89.5 }, { id: 2, attendance: 0, tasks: 0, avgScore: 0 }]);
    expect(result.scoreDistribution.find((band) => band.range === "80 - 89").count).toBe(1);
  });

  it("counts only the latest roster attempt per task and ignores draft scores", async () => {
    mockModels.Class.findAll.mockResolvedValue([
      { id: 1, tasks: [{ id: 10 }, { id: 11 }], mentees: [{ id: 3 }] },
    ]);
    const attempt = (id, TaskId, UserId, status, score) => ({
      id, TaskId, UserId, status, Task: { ClassId: 1 }, AssessmentResult: { finalScore: score },
    });
    mockModels.TaskSubmission.findAll.mockResolvedValue([
      attempt(1, 10, 3, "Reviewed", 95), attempt(4, 10, 3, "Under Review", 99),
      attempt(3, 10, 3, "Submitted", null), attempt(2, 11, 3, "Graded", 0),
      attempt(5, 10, 9, "Graded", 85),
    ]);
    const result = await ReportsService.getDashboard({}, { role: "Admin" });
    expect(result.stats).toMatchObject({ taskCompletionRate: 100, avgAssessmentScore: 0 });
    expect(result.taskStatistics).toMatchObject({ total: 2, submitted: 2, pending: 1, reviewed: 1 });
    expect(result.scoreDistribution.map((band) => band.count)).toEqual([0, 0, 0, 0, 1]);
    expect(result.classPerformance[0]).toMatchObject({ tasks: 100, avgScore: 0 });
    expect(result.menteesNeedingAttention[0]).toMatchObject({ tasks: 100, score: 0 });
  });

  it("retains the class needing attention when a mentee also passes another class", async () => {
    mockModels.Class.findAll.mockResolvedValue([
      { id: 1, name: "A", tasks: [{ id: 10 }], mentees: [{ id: 3 }] },
      { id: 2, name: "B", tasks: [{ id: 20 }], mentees: [{ id: 3 }] },
    ]);
    mockModels.TaskSubmission.findAll.mockResolvedValue([
      { id: 1, UserId: 3, TaskId: 10, Task: { ClassId: 1 }, status: "Reviewed", score: 55 },
      { id: 2, UserId: 3, TaskId: 20, Task: { ClassId: 2 }, status: "Graded", score: 95 },
    ]);
    const result = await ReportsService.getDashboard({}, { role: "Admin" });
    expect(result.menteeProgressOverview).toMatchObject({ total: 1, needsHelp: 1 });
    expect(result.menteesNeedingAttention).toEqual([expect.objectContaining({ id: 3, class: "A", score: 55 })]);
    expect(result.taskStatistics.reviewed).toBe(2);
  });

  it.each([{ ClassId: 1 }, { MentorId: 7 }, { status: "Draft" }])("scopes the admin population for %o", async (filters) => {
    mockModels.Class.findAll.mockResolvedValue([{ id: 1, MentorId: 7, mentees: [{ id: 3 }] }]);
    await ReportsService.getDashboard(filters, { id: 1, role: "Admin" });
    expect(mockModels.User.findAll.mock.calls[0][0].where).toEqual({ id: [7, 3] });
  });

  it("keeps organization population unfiltered only when no class filter applies", async () => {
    await ReportsService.getDashboard({ status: "All" }, { role: "Owner" });
    expect(mockModels.User.findAll.mock.calls[0][0].where).toBeUndefined();
    await ReportsService.getDashboard({ ClassId: 99 }, { role: "Owner" });
    expect(mockModels.User.findAll.mock.calls[1][0].where).toEqual({ id: [] });
  });

  it("rejects an invalid date range", async () => {
    await expect(ReportsService.getDashboard(
      { startDate: "2026-02-01", endDate: "2026-01-01" },
      { id: 1, role: "Owner" },
    )).rejects.toThrow("startDate must be before endDate");
  });
});
