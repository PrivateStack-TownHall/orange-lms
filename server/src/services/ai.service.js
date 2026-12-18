const { ClassUser, Meeting, Task, TaskSubmission, Class, AssessmentResult } = require("../models");
const ROLES = require("../constants/roles");
const mentorScope = require("./mentorSubstitution.service");
const provider = require("./aiProvider.service");

const staff = [ROLES.OWNER, ROLES.ADMIN, ROLES.MENTOR];
const text = (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 4000;
const invalid = () => { throw provider.failure("Invalid AI output", 502); };
const draft = (data) => ({ requiresApproval: true, ...data });

class AiService {
  static async scope(ClassId, MeetingId, user, roles) {
    if (!roles.includes(user?.role)) throw new Error("Permission denied");
    if (user.role === ROLES.MENTOR) await mentorScope.assertCanAccess({ ClassId, MeetingId, currentUser: user });
    if ([ROLES.REVIEWER, ROLES.MENTEE].includes(user.role)) {
      const assignment = await ClassUser.findOne({ where: { ClassId, UserId: user.id, roleInClass: user.role, status: "Active" } });
      if (!assignment) throw new Error("Permission denied");
    }
  }

  static publicTopic(data) {
    if (data?.confirmExternalProcessing !== true || !text(data.topic) || data.topic.length > 500) {
      throw provider.failure("A public topic and external processing confirmation are required", 422);
    }
    return { topic: data.topic };
  }

  static async taskDraft(id, user, data) {
    const meeting = await Meeting.findByPk(id);
    if (!meeting) throw new Error("Meeting not found");
    await this.scope(meeting.ClassId, meeting.id, user, staff);
    const result = await provider.generate("task", "Produce name and description strings for one practical task on the supplied public topic.", this.publicTopic(data), user);
    if (!text(result.name) || result.name.length > 255 || !text(result.description)) invalid();
    return draft({ name: result.name, description: result.description });
  }

  static async rubricDraft(id, user, data) {
    const task = await Task.findByPk(id);
    if (!task) throw new Error("Task not found");
    await this.scope(task.ClassId, task.MeetingId, user, staff);
    const result = await provider.generate("rubric", "Return criteria array (1-8), each with title, description and positive integer percentage. Percentages must total exactly 100.", this.publicTopic(data), user);
    const items = result.criteria;
    if (!Array.isArray(items) || !items.length || items.length > 8 ||
      items.some((c) => !c || !text(c.title) || c.title.length > 255 || !text(c.description) || !Number.isInteger(c.percentage) || c.percentage < 1) ||
      items.reduce((sum, c) => sum + c.percentage, 0) !== 100) invalid();
    return draft({ criteria: items.map((c, index) => ({ title: c.title, description: c.description, percentage: c.percentage, order: index + 1 })) });
  }

  static async feedbackDraft(id, user) {
    const submission = await TaskSubmission.findByPk(id, { include: [Task, AssessmentResult] });
    if (!submission?.Task) throw new Error("Submission not found");
    const task = submission.Task;
    await this.scope(task.ClassId, task.MeetingId, user, [...staff, ROLES.REVIEWER]);
    const score = submission.AssessmentResult?.finalScore ?? submission.score;
    const feedback = score == null
      ? "Review the submitted work against the task criteria before assigning a grade. Identify demonstrated strengths and specific improvements."
      : `Recorded score: ${score}. Review each criterion and explain the evidence supporting the score. Provide specific next steps for improvement.`;
    return draft({ feedback, source: "local-template" });
  }
}

module.exports = AiService;
