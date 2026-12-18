const router = require("express").Router();
const { authorization } = require("../middlewares");
const { AiController } = require("../controllers");

router.post("/meetings/:id/task-draft", authorization("task", "create"), AiController.task);
router.post("/tasks/:id/rubric-draft", authorization("taskCriteria", "create"), AiController.rubric);
router.post("/submissions/:id/feedback-draft", authorization("task", "review"), AiController.feedback);
router.get("/classes/:id/performance", authorization("reports", "read"), AiController.performance);
router.get("/classes/:id/recommendations", authorization("class", "read"), AiController.recommendations);

module.exports = router;
