const mockModels = { Notification: { findAndCountAll: jest.fn(), findByPk: jest.fn() }, Class: {} };
jest.mock("../src/models", () => mockModels);
const mockJwt = { verifyToken: jest.fn() };
jest.mock("../src/helpers", () => ({ jwt: mockJwt }));
jest.mock("../src/services", () => ({
  notificationService: jest.requireActual("../src/services/notification.service"),
}));
const request = require("supertest");
const app = require("../src/app");

describe("reviewer reminder notifications", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockJwt.verifyToken.mockReturnValue({ id: 9, role: "Reviewer" });
  });

  it("loads only the reviewer's own notifications", async () => {
    mockModels.Notification.findAndCountAll.mockResolvedValue({ rows: [], count: 0 });
    const response = await request(app).get("/api/notifications?UserId=8").set("Authorization", "Bearer token");
    expect(response.status).toBe(200);
    expect(mockModels.Notification.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({ where: { UserId: 9 } }));
  });

  it("rejects marking another user's reminder as read", async () => {
    const update = jest.fn();
    mockModels.Notification.findByPk.mockResolvedValue({ UserId: 8, update });
    const response = await request(app).put("/api/notifications/1/read").set("Authorization", "Bearer token");
    expect(response.status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });
});
