const mockService = { findByClass: jest.fn() };
const mockJwt = { verifyToken: jest.fn() };
jest.mock("../src/services", () => ({ gradingMatrixService: mockService }));
jest.mock("../src/helpers", () => ({ jwt: mockJwt }));

const request = require("supertest");
const app = require("../src/app");

describe("grading matrix endpoint", () => {
  beforeEach(() => jest.resetAllMocks());

  it("returns the standard response contract to a reviewer", async () => {
    const user = { id: 7, role: "Reviewer" };
    const matrix = { class: { id: 1 }, meetings: [], tasks: [], rows: [] };
    mockJwt.verifyToken.mockReturnValue(user);
    mockService.findByClass.mockResolvedValue(matrix);
    const response = await request(app).get("/api/classes/1/grading-matrix").set("Authorization", "Bearer token");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ success: true, data: matrix });
    expect(mockService.findByClass).toHaveBeenCalledWith("1", user);
  });

  it("denies a mentee at the route", async () => {
    mockJwt.verifyToken.mockReturnValue({ id: 7, role: "Mentee" });
    const response = await request(app).get("/api/classes/1/grading-matrix").set("Authorization", "Bearer token");
    expect(response.status).toBe(403);
    expect(mockService.findByClass).not.toHaveBeenCalled();
  });

  it("returns 403 when the service rejects class access", async () => {
    mockJwt.verifyToken.mockReturnValue({ id: 7, role: "Mentor" });
    mockService.findByClass.mockRejectedValue(new Error("Permission denied"));
    const response = await request(app).get("/api/classes/1/grading-matrix").set("Authorization", "Bearer token");
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ success: false, data: null });
  });
});
