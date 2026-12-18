const { Op } = require("sequelize");
const {
  User,
  Class,
  Meeting,
  Task,
  TaskSubmission,
  AssessmentResult,
  Attendance,
} = require("../models");

const ROLES = require("../constants/roles");

const pct = (part, total) => (total > 0 ? Number(((part / total) * 100).toFixed(1)) : 0);

const round1 = (n) => Number((n || 0).toFixed(1));

const PRESENT_ATTENDANCE_STATUSES = new Set(["Present", "Late"]);
const REVIEWED_STATUSES = new Set(["Graded", "Reviewed"]);
const PENDING_STATUSES = new Set(["Submitted", "Under Review"]);

const publishedScores = (submissions) => submissions
  .filter((s) => REVIEWED_STATUSES.has(s.status))
  .map((s) => s.AssessmentResult?.finalScore ?? s.score)
  .filter((score) => score != null)
  .map(Number);

const groupBy = (items, keyFor) => {
  const groups = new Map();
  for (const item of items) {
    const key = keyFor(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
};

const toDate = (value, label) => {
  if (!value) return undefined;

  const parsed = new Date(value);
  if (label === "endDate" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    parsed.setUTCHours(23, 59, 59, 999);
  }
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid ${label}`);
  }

  return parsed;
};

class ReportsService {
  /**
   * Single aggregated payload powering the Reports dashboard.
   * Owner and Admin can query all classes. Mentors are restricted to classes
   * assigned to them, regardless of user-supplied query parameters.
   */
  static async getDashboard(filters = {}, currentUser) {
    const { startDate, endDate, ClassId, MentorId, status } = filters;
    const start = toDate(startDate, "startDate");
    const end = toDate(endDate, "endDate");

    if (start && end && start > end) {
      throw new Error("startDate must be before endDate");
    }

    const dateWhere = start && end
      ? { [Op.between]: [start, end] }
      : start
        ? { [Op.gte]: start }
        : end
          ? { [Op.lte]: end }
          : undefined;

    const classWhere = {};
    if (ClassId) classWhere.id = ClassId;
    if (MentorId) classWhere.MentorId = MentorId;
    if (status && status !== "All") classWhere.status = status;

    if (currentUser?.role === ROLES.MENTOR) {
      classWhere.MentorId = currentUser.id;
    }

    const classes = await Class.findAll({
      where: classWhere,
      attributes: ["id", "name", "status", "MentorId"],
      include: [
        { model: User, as: "mentor", attributes: ["id", "name"] },
        {
          model: User,
          as: "mentees",
          attributes: ["id", "name"],
          through: {
            attributes: ["progressPercentage"],
            where: { roleInClass: "Mentee" },
          },
        },
        {
          model: Meeting,
          as: "meetings",
          separate: true,
          attributes: ["id", "ClassId"],
          required: false,
          ...(dateWhere ? { where: { meetingDate: dateWhere } } : {}),
        },
        { model: Task, as: "tasks", separate: true, attributes: ["id", "ClassId"] },
      ],
    });

    const classIds = classes.map((c) => c.id);

    const scopedUserIds = new Set(
      classes.flatMap((cls) => [cls.MentorId, ...(cls.mentees || []).map((mentee) => mentee.id)])
        .filter(Boolean),
    );
    if (currentUser?.role === ROLES.MENTOR) scopedUserIds.add(currentUser.id);

    const [users, attempts, attendances] = await Promise.all([
      User.findAll({
        attributes: ["id", "role", "createdAt"],
        ...(Object.keys(classWhere).length
          ? { where: { id: [...scopedUserIds] } }
          : {}),
      }),
      classIds.length ? TaskSubmission.findAll({
        attributes: ["id", "UserId", "TaskId", "submittedAt", "status", "score"],
        include: [
          { model: Task, required: true, attributes: ["id", "ClassId", "dueDate"], where: { ClassId: classIds } },
          { model: AssessmentResult, attributes: ["finalScore"] },
        ],
        where: dateWhere ? { submittedAt: dateWhere } : undefined,
      }) : [],
      classIds.length ? Attendance.findAll({
        include: [
          {
            model: Meeting,
            required: true,
            attributes: ["id", "ClassId"],
            where: { ClassId: classIds },
          },
        ],
        where: dateWhere ? { createdAt: dateWhere } : undefined,
      }) : [],
    ]);

    const rosterByClass = new Map(classes.map((c) => [c.id, new Set((c.mentees || []).map((m) => m.id))]));
    // Match Grading Matrix: within the reporting period, one slot uses its highest attempt ID.
    const latestBySlot = new Map();
    for (const attempt of attempts) {
      if (!rosterByClass.get(attempt.Task.ClassId)?.has(attempt.UserId)) continue;
      const key = `${attempt.TaskId}:${attempt.UserId}`;
      const previous = latestBySlot.get(key);
      if (!previous || attempt.id > previous.id) latestBySlot.set(key, attempt);
    }
    const submissions = [...latestBySlot.values()];
    const attendanceByClass = groupBy(attendances, (a) => a.Meeting?.ClassId);
    const submissionsByClass = groupBy(submissions, (s) => s.Task?.ClassId);
    const attendanceByMember = groupBy(attendances, (a) => `${a.Meeting?.ClassId}:${a.UserId}`);
    const submissionsByMember = groupBy(submissions, (s) => `${s.Task?.ClassId}:${s.UserId}`);

    /* ---------------- Top Stat Cards ---------------- */

    const totalUsers = users.length;
    const activeClasses = classes.filter((c) => c.status === "Active").length;
    const totalMeetings = classes.reduce((sum, c) => sum + (c.meetings?.length || 0), 0);

    const submittedCount = submissions.length;
    const totalTaskSlots = classes.reduce(
      (sum, c) => sum + (c.tasks?.length || 0) * (c.mentees?.length || 0),
      0,
    );
    const taskCompletionRate = pct(submittedCount, totalTaskSlots);

    const presentLike = attendances.filter((a) =>
      PRESENT_ATTENDANCE_STATUSES.has(a.status),
    ).length;
    const avgAttendance = pct(presentLike, attendances.length);

    const scoredResults = publishedScores(submissions);

    const avgAssessmentScore = round1(
      scoredResults.reduce((a, b) => a + b, 0) / (scoredResults.length || 1),
    );

    const activeMentors = new Set(classes.map((c) => c.MentorId).filter(Boolean)).size;

    const stats = {
      totalUsers,
      activeClasses,
      totalMeetings,
      taskCompletionRate,
      avgAttendance,
      avgAssessmentScore,
      activeMentors,
    };

    /* ---------------- Class Performance ---------------- */

    const classPerformance = classes.map((c) => {
      const classAttendances = attendanceByClass.get(c.id) || [];
      const classAttendanceRate = pct(
        classAttendances.filter((a) => PRESENT_ATTENDANCE_STATUSES.has(a.status)).length,
        classAttendances.length,
      );

      const classTasks = c.tasks || [];
      const classSubmissions = submissionsByClass.get(c.id) || [];
      const classTaskSlots = classTasks.length * (c.mentees?.length || 0);
      const classTaskRate = pct(classSubmissions.length, classTaskSlots);

      const classScores = publishedScores(classSubmissions);
      const classAvgScore = round1(
        classScores.reduce((a, b) => a + b, 0) / (classScores.length || 1),
      );

      const progress =
        (c.mentees || []).reduce(
          (sum, m) => sum + Number(m.ClassUser?.progressPercentage || 0),
          0,
        ) / ((c.mentees || []).length || 1);

      return {
        id: c.id,
        name: c.name,
        mentees: c.mentees?.length || 0,
        attendance: classAttendanceRate,
        tasks: classTaskRate,
        avgScore: classAvgScore,
        progress: round1(progress),
      };
    });

    /* ---------------- Attendance Overview ---------------- */

    const attendanceOverview = {
      present: attendances.filter((a) => a.status === "Present").length,
      late: attendances.filter((a) => a.status === "Late").length,
      absent: attendances.filter((a) => a.status === "Absent").length,
      excused: attendances.filter((a) => a.status === "Excused").length,
      total: attendances.length,
      avgAttendance,
    };

    const classesWithLowestAttendance = [...classPerformance]
      .sort((a, b) => a.attendance - b.attendance)
      .slice(0, 5)
      .map((c) => ({ id: c.id, name: c.name, attendance: c.attendance }));

    /* ---------------- Task & Assessment Summary ---------------- */

    const pendingSubmissions = submissions.filter((s) => PENDING_STATUSES.has(s.status));
    const taskStatistics = {
      total: totalTaskSlots,
      submitted: submissions.length,
      pending: pendingSubmissions.length,
      reviewed: submissions.filter((s) => REVIEWED_STATUSES.has(s.status)).length,
      overdue: submissions.filter(
        (s) => s.Task?.dueDate && new Date(s.submittedAt) > new Date(s.Task.dueDate),
      ).length,
    };

    const assessmentOverview = {
      averageScore: avgAssessmentScore,
      highestScore: scoredResults.length ? scoredResults.reduce((a, b) => Math.max(a, b)) : 0,
      lowestScore: scoredResults.length ? scoredResults.reduce((a, b) => Math.min(a, b)) : 0,
      passRate: pct(scoredResults.filter((s) => s >= 70).length, scoredResults.length),
    };

    /* ---------------- Score Distribution ---------------- */

    const bands = [
      { label: "90 - 100", min: 90, max: 101 },
      { label: "80 - 89", min: 80, max: 90 },
      { label: "70 - 79", min: 70, max: 80 },
      { label: "60 - 69", min: 60, max: 70 },
      { label: "< 60", min: 0, max: 60 },
    ];

    const scoreDistribution = bands.map((b) => {
      const count = scoredResults.filter((s) => s >= b.min && s < b.max && s <= 100).length;
      return {
        range: b.label,
        count,
        percentage: pct(count, scoredResults.length),
      };
    });

    /* ---------------- Mentor Performance ---------------- */

    const mentorMap = new Map();

    classes.forEach((c) => {
      if (!c.MentorId) return;

      if (!mentorMap.has(c.MentorId)) {
        mentorMap.set(c.MentorId, {
          id: c.MentorId,
          name: c.mentor?.name || "Unknown",
          classes: 0,
          meetings: 0,
          tasks: 0,
          attendanceSum: 0,
          attendanceCount: 0,
        });
      }

      const entry = mentorMap.get(c.MentorId);
      entry.classes += 1;
      entry.meetings += c.meetings?.length || 0;
      entry.tasks += c.tasks?.length || 0;

      const classAttendances = attendanceByClass.get(c.id) || [];
      entry.attendanceSum += classAttendances.filter((a) =>
        PRESENT_ATTENDANCE_STATUSES.has(a.status),
      ).length;
      entry.attendanceCount += classAttendances.length;
    });

    const mentorPerformance = [...mentorMap.values()].map((m) => {
      const attendanceRate = pct(m.attendanceSum, m.attendanceCount);
      const activityLevel =
        attendanceRate >= 85 ? "High" : attendanceRate >= 70 ? "Medium" : "Low";

      return {
        id: m.id,
        name: m.name,
        classes: m.classes,
        meetings: m.meetings,
        tasks: m.tasks,
        attendance: attendanceRate,
        activityLevel,
      };
    });

    /* ---------------- Mentee Progress Overview ---------------- */

    const menteeScores = new Map();

    classes.forEach((c) => {
      (c.mentees || []).forEach((m) => {
        const classAttendances = attendanceByMember.get(`${c.id}:${m.id}`) || [];
        const attendanceRate = pct(
          classAttendances.filter((a) => PRESENT_ATTENDANCE_STATUSES.has(a.status)).length,
          classAttendances.length,
        );

        const menteeSubmissions = submissionsByMember.get(`${c.id}:${m.id}`) || [];
        const taskRate = pct(menteeSubmissions.length, c.tasks?.length || 0);

        const menteeScoreValues = publishedScores(menteeSubmissions);
        const avgScore = round1(
          menteeScoreValues.reduce((a, b) => a + b, 0) / (menteeScoreValues.length || 1),
        );

        // Keep one row per mentee, representing the class most in need of attention.
        const previous = menteeScores.get(m.id);
        if (previous && (previous.score < avgScore || (previous.score === avgScore && previous.classId <= c.id))) return;
        menteeScores.set(m.id, {
          classId: c.id,
          id: m.id,
          name: m.name,
          class: c.name,
          attendance: attendanceRate,
          tasks: taskRate,
          score: avgScore,
        });
      });
    });

    const menteeList = [...menteeScores.values()].map(({ classId, ...m }) => {
      let statusLabel = "On Track";
      if (m.score >= 85) statusLabel = "Excellent";
      else if (m.score < 50) statusLabel = "At Risk";
      else if (m.score < 70) statusLabel = "Needs Help";

      return { ...m, status: statusLabel };
    });

    const menteeProgressOverview = {
      total: menteeList.length,
      excellent: menteeList.filter((m) => m.status === "Excellent").length,
      onTrack: menteeList.filter((m) => m.status === "On Track").length,
      needsHelp: menteeList.filter((m) => m.status === "Needs Help").length,
      atRisk: menteeList.filter((m) => m.status === "At Risk").length,
    };

    const menteesNeedingAttention = menteeList
      .filter((m) => ["At Risk", "Needs Help"].includes(m.status))
      .sort((a, b) => a.score - b.score)
      .slice(0, 10);

    /* ---------------- User Growth (last 6 months) ---------------- */

    const months = [];
    const now = new Date();

    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ label: d.toLocaleString("en-US", { month: "short" }), year: d.getFullYear(), month: d.getMonth() });
    }

    const userGrowth = months.map(({ label, year, month }) => {
      const cutoff = new Date(year, month + 1, 1);

      const usersSoFar = users.filter((u) => new Date(u.createdAt) < cutoff);

      return {
        month: label,
        mentees: usersSoFar.filter((u) => u.role === ROLES.MENTEE).length,
        mentors: usersSoFar.filter((u) => u.role === ROLES.MENTOR).length,
        activeUsers: usersSoFar.length,
      };
    });

    /* ---------------- Needs Attention Alerts ---------------- */

    const needsAttentionAlerts = [];

    const lowAttendanceClasses = classPerformance.filter((c) => c.attendance < 70);
    if (lowAttendanceClasses.length > 0) {
      needsAttentionAlerts.push({
        type: "warning",
        message: `${lowAttendanceClasses.length} classes have attendance below 70%`,
        detail: "Please review and take action.",
      });
    }

    if (pendingSubmissions.length > 0) {
      needsAttentionAlerts.push({
        type: "warning",
        message: `${new Set(pendingSubmissions.map((s) => s.UserId)).size} mentees have pending tasks`,
        detail: "Follow up with mentees.",
      });
    }

    return {
      filters: {
        startDate: start?.toISOString() || null,
        endDate: end?.toISOString() || null,
        ClassId: ClassId ? Number(ClassId) : null,
        MentorId: currentUser?.role === ROLES.MENTOR ? currentUser.id : MentorId ? Number(MentorId) : null,
        status: status || "All",
      },
      scope: currentUser?.role === ROLES.MENTOR ? "Mentor" : "Organization",
      stats,
      classPerformance,
      attendanceOverview,
      classesWithLowestAttendance,
      taskStatistics,
      assessmentOverview,
      scoreDistribution,
      mentorPerformance,
      menteeProgressOverview,
      menteesNeedingAttention,
      userGrowth,
      needsAttentionAlerts,
    };
  }
}

module.exports = ReportsService;
