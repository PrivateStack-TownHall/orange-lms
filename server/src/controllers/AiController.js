const aiService = require("../services/ai.service");

class AiController {
  static async task(req, res, next) {
    try { res.json(await aiService.taskDraft(req.params.id, req.user, req.body)); } catch (error) { next(error); }
  }
  static async rubric(req, res, next) {
    try { res.json(await aiService.rubricDraft(req.params.id, req.user, req.body)); } catch (error) { next(error); }
  }
  static async feedback(req, res, next) {
    try { res.json(await aiService.feedbackDraft(req.params.id, req.user)); } catch (error) { next(error); }
  }
}

module.exports = AiController;
