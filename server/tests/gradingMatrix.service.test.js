const mockModels = {
  Class: { findByPk: jest.fn() },
  ClassUser: { findOne: jest.fn(), findAll: jest.fn() },
  User: {},
  Meeting: { findOne: jest.fn(), findAll: jest.fn() },
  Task: { findAll: jest.fn() },
  TaskSubmission: { findAll: jest.fn() },
  AssessmentResult: {},
};
jest.mock("../src/models", () => mockModels);
jest.mock("../src/services/mentorSubstitution.service", () => ({ getScope: jest.fn() }));

const service = require("../src/services/gradingMatrix.service");
const substitutions = require("../src/services/mentorSubstitution.service");

describe("grading matrix", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockModels.Class.findByPk.mockResolvedValue({ id: 1, name: "Web", code: "WEB" });
    mockModels.Meeting.findAll.mockResolvedValue([{ id: 10, meetingNumber: 1 }]);
    mockModels.ClassUser.findAll.mockResolvedValue([{ UserId: 7, User: { id: 7, name: "Student", email: "s@example.test" } }]);
    mockModels.Task.findAll.mockResolvedValue([{ id: 20, MeetingId: 10 }, { id: 21, MeetingId: 10 }, { id: 22, MeetingId: 10 }]);
    mockModels.TaskSubmission.findAll.mockResolvedValue([
      { id: 9, UserId: 7, TaskId: 20, status: "Graded", AssessmentResult: { id: 4, finalScore: "0.00" } },
      { id: 8, UserId: 7, TaskId: 20, status: "Reviewed", score: 90 },
      { id: 7, UserId: 7, TaskId: 21, status: "Under Review", AssessmentResult: { id: 5, finalScore: "70" } },
    ]);
  });

  it("includes missing submissions, zero grades, latest attempts and hides draft scores", async () => {
    const result = await service.findByClass(1, { role: "Admin" });
    expect(result.rows[0]).toMatchObject({
      submittedCount: 2, gradedCount: 1,
      cells: [
        { TaskId: 20, TaskSubmissionId: 9, score: 0, status: "Graded" },
        { TaskId: 21, score: null, status: "Under Review" },
        { TaskId: 22, TaskSubmissionId: null, score: null, status: "Not Submitted" },
      ],
    });
    expect(mockModels.TaskSubmission.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: { TaskId: [20, 21, 22], UserId: [7] }, order: [["id", "DESC"]],
    }));
  });

  it("restricts a substitute mentor to assigned meetings", async () => {
    substitutions.getScope.mockResolvedValue({ classIds: [], meetingIds: [10] });
    mockModels.Meeting.findOne.mockResolvedValue({ id: 10 });
    await service.findByClass(1, { id: 8, role: "Mentor" });
    expect(mockModels.Meeting.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { ClassId: 1, id: [10] } }));
    expect(mockModels.Task.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { ClassId: 1, MeetingId: [10] } }));
  });

  it("denies an unrelated mentor before querying the roster", async () => {
    substitutions.getScope.mockResolvedValue({ classIds: [], meetingIds: [] });
    mockModels.Meeting.findOne.mockResolvedValue(null);
    await expect(service.findByClass(1, { id: 8, role: "Mentor" })).rejects.toThrow("Permission denied");
    expect(mockModels.ClassUser.findAll).not.toHaveBeenCalled();
  });

  it("requires an active reviewer assignment", async () => {
    mockModels.ClassUser.findOne.mockResolvedValue(null);
    await expect(service.findByClass(1, { id: 9, role: "Reviewer" })).rejects.toThrow("Permission denied");
    expect(mockModels.ClassUser.findOne).toHaveBeenCalledWith({ where: { ClassId: 1, UserId: 9, roleInClass: "Reviewer", status: "Active" } });
    mockModels.ClassUser.findOne.mockResolvedValue({ id: 3 });
    await expect(service.findByClass(1, { id: 9, role: "Reviewer" })).resolves.toHaveProperty("rows");
  });

  it("denies mentees without querying a class", async () => {
    await expect(service.findByClass(1, { role: "Mentee" })).rejects.toThrow("Permission denied");
    expect(mockModels.Class.findByPk).not.toHaveBeenCalled();
  });

  it("returns an empty matrix when there are no tasks", async () => {
    mockModels.Task.findAll.mockResolvedValue([]);
    const result = await service.findByClass(1, { role: "Owner" });
    expect(result.rows[0]).toMatchObject({ cells: [], submittedCount: 0, gradedCount: 0 });
    expect(mockModels.TaskSubmission.findAll).not.toHaveBeenCalled();
  });

  it("rejects unknown classes", async () => {
    mockModels.Class.findByPk.mockResolvedValue(null);
    await expect(service.findByClass(1, { role: "Admin" })).rejects.toThrow("Class not found");
  });
});
