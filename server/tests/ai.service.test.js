const mockModels = {
  Class: { findByPk: jest.fn() }, ClassUser: { findOne: jest.fn(), findAll: jest.fn() },
  Meeting: { findByPk: jest.fn(), findAll: jest.fn() }, Task: { findByPk: jest.fn(), findAll: jest.fn() },
  TaskSubmission: { findByPk: jest.fn(), findAll: jest.fn() }, AssessmentResult: {},
  Attendance: { findAll: jest.fn() },
};
jest.mock("../src/models", () => mockModels);
jest.mock("../src/services/mentorSubstitution.service", () => ({ assertCanAccess: jest.fn() }));
jest.mock("../src/services/aiProvider.service", () => ({
  generate: jest.fn(), failure: (message, status) => Object.assign(new Error(message), { status }),
}));
const service = require("../src/services/ai.service");
const provider = require("../src/services/aiProvider.service");
const scope = require("../src/services/mentorSubstitution.service");
const admin = { id: 1, role: "Admin" };
const topic = { topic: "HTML semantics", confirmExternalProcessing: true };

beforeEach(() => {
  jest.resetAllMocks();
  mockModels.Meeting.findByPk.mockResolvedValue({ id: 2, ClassId: 1, description: "Private content" });
  mockModels.Task.findByPk.mockResolvedValue({ id: 3, ClassId: 1, MeetingId: 2 });
});

test("only explicitly confirmed public topic is sent externally", async () => {
  provider.generate.mockResolvedValue({ name: "HTML", description: "Build a page", score: 100 });
  await expect(service.taskDraft(2, admin, topic)).resolves.toEqual({ requiresApproval: true, name: "HTML", description: "Build a page" });
  expect(provider.generate).toHaveBeenCalledWith("task", expect.any(String), { topic: "HTML semantics" }, admin);
});

test("rejects missing confirmation and cross-class mentor", async () => {
  await expect(service.taskDraft(2, admin, { topic: "HTML" })).rejects.toMatchObject({ status: 422 });
  scope.assertCanAccess.mockRejectedValue(new Error("Permission denied"));
  await expect(service.taskDraft(2, { id: 9, role: "Mentor" }, topic)).rejects.toThrow("Permission denied");
  expect(provider.generate).not.toHaveBeenCalled();
});

test("validates rubric weights and strips extra fields", async () => {
  provider.generate.mockResolvedValueOnce({ criteria: [{ title: "Quality", description: "Good code", percentage: 90 }] });
  await expect(service.rubricDraft(3, admin, topic)).rejects.toMatchObject({ status: 502 });
  provider.generate.mockResolvedValueOnce({ criteria: [{ title: "Quality", description: "Good code", percentage: 100, TaskId: 999 }] });
  await expect(service.rubricDraft(3, admin, topic)).resolves.toEqual({ requiresApproval: true, criteria: [{ title: "Quality", description: "Good code", percentage: 100, order: 1 }] });
});

test("feedback stays local and requires reviewer assignment", async () => {
  mockModels.TaskSubmission.findByPk.mockResolvedValue({ Task: { ClassId: 1, MeetingId: 2 }, score: 0 });
  const reviewer = { id: 9, role: "Reviewer" };
  await expect(service.feedbackDraft(5, reviewer)).rejects.toThrow("Permission denied");
  mockModels.ClassUser.findOne.mockResolvedValue({});
  await expect(service.feedbackDraft(5, reviewer)).resolves.toMatchObject({ source: "local-template", feedback: expect.stringContaining("0") });
  expect(provider.generate).not.toHaveBeenCalled();
});

test("personal metrics use only authenticated mentee and exclude draft scores", async () => {
  mockModels.Class.findByPk.mockResolvedValue({ id: 1 });
  mockModels.ClassUser.findOne.mockResolvedValue({});
  mockModels.ClassUser.findAll.mockResolvedValue([{ UserId: 9 }]);
  mockModels.Meeting.findAll.mockResolvedValue([{ id: 2 }]);
  mockModels.Task.findAll.mockResolvedValue([{ id: 3 }]);
  mockModels.Attendance.findAll.mockResolvedValue([]);
  mockModels.TaskSubmission.findAll.mockResolvedValue([{ UserId: 9, TaskId: 3, status: "Under Review", AssessmentResult: { finalScore: 90 } }]);
  const result = await service.insights(1, { id: 9, role: "Mentee" }, true);
  expect(result.metrics).toEqual({ attendance: 0, taskCompletion: 100, averageScore: null, gradedCount: 0 });
  expect(mockModels.ClassUser.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { ClassId: 1, UserId: 9, roleInClass: "Mentee", status: "Active" } }));
  expect(provider.generate).not.toHaveBeenCalled();
});
