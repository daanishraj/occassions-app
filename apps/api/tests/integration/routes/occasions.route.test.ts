import app from "@/app";
import { Month, OccasionType } from "@prisma/client";
import request from "supertest";
import { TEST_USER_ID } from "../../helpers/constants";

describe("/occasions", () => {
  const path = "/occasions";
  const testUserId = TEST_USER_ID;

  describe("GET /", () => {
    it("should get all the occasions when a request is made", async () => {
      const response = await request(app)
        .get(path)
        .set("Authorization", `Bearer ${testUserId}`);
      
      if (response.status !== 200) {
        console.error('Response status:', response.status);
        console.error('Response body:', response.body);
      }
      
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBeGreaterThanOrEqual(2); 
      
      if (response.body.length > 0) {
        expect(response.body[0]).toHaveProperty('id');
        expect(response.body[0]).toHaveProperty('userId', testUserId);
        expect(response.body[0]).toHaveProperty('name');
        expect(response.body[0]).toHaveProperty('occasionType');
        expect(response.body[0]).toHaveProperty('month');
        expect(response.body[0]).toHaveProperty('day');
      }
    });
  });

  describe("remindDaysBefore (advance reminders)", () => {
    const base = {
      userId: testUserId,
      name: "Reminder Test",
      occasionType: OccasionType.Birthday,
      month: Month.March,
      day: 10,
    };
    const post = (body: object) =>
      request(app).post(path).set("Authorization", `Bearer ${testUserId}`).send(body);
    const put = (id: string, body: object) =>
      request(app).put(`${path}/${id}`).set("Authorization", `Bearer ${testUserId}`).send(body);

    it.each([1, 3, 7, 14])("POST accepts %i and stores it", async (days) => {
      const response = await post({ ...base, remindDaysBefore: days });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty("remindDaysBefore", days);
    });

    it("POST without the field stores null (no reminder)", async () => {
      const response = await post(base);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty("remindDaysBefore", null);
    });

    it.each([[5], [0], [-3], ["3"], [3.5]])("POST rejects %j with 400", async (value) => {
      const response = await post({ ...base, remindDaysBefore: value });

      expect(response.status).toBe(400);
    });

    it("GET returns the field", async () => {
      await post({ ...base, name: "Reminder GET Test", remindDaysBefore: 7 });

      const response = await request(app).get(path).set("Authorization", `Bearer ${testUserId}`);
      const saved = response.body.find((o: { name: string }) => o.name === "Reminder GET Test");

      expect(saved).toHaveProperty("remindDaysBefore", 7);
    });

    describe("PUT", () => {
      let id: string;
      const { userId: _userId, ...editBase } = base;

      beforeEach(async () => {
        id = (await post({ ...base, remindDaysBefore: 3 })).body.id;
      });

      it("changes the lead time", async () => {
        const response = await put(id, { ...editBase, remindDaysBefore: 14 });

        expect(response.status).toBe(200);
        expect(response.body).toHaveProperty("remindDaysBefore", 14);
      });

      it("null clears the reminder", async () => {
        const response = await put(id, { ...editBase, remindDaysBefore: null });

        expect(response.status).toBe(200);
        expect(response.body).toHaveProperty("remindDaysBefore", null);
      });

      it("omitting the field leaves it unchanged (older clients keep working)", async () => {
        const response = await put(id, { ...editBase, name: "Renamed" });

        expect(response.status).toBe(200);
        expect(response.body).toHaveProperty("remindDaysBefore", 3);
      });

      it("rejects an invalid value with 400", async () => {
        const response = await put(id, { ...editBase, remindDaysBefore: 2 });

        expect(response.status).toBe(400);
      });
    });
  });

  describe("PUT /:id", () => {
    let occasionId: string;

    beforeEach(async () => {
      // Create an occasion to edit
      const newOccasion = {
        userId: testUserId,
        name: "Occasion to Edit",
        occasionType: OccasionType.Anniversary,
        month: Month.April,
        day: 5,
      };

      const createResponse = await request(app)
        .post(path)
        .set("Authorization", `Bearer ${testUserId}`)
        .send(newOccasion);

      occasionId = createResponse.body.id;
    });

    it("should edit an existing occasion with valid data", async () => {
      const updatedData = {
        name: "Updated Occasion Name",
        occasionType: OccasionType.Birthday,
        month: Month.December,
        day: 25,
      };

      const response = await request(app)
        .put(`${path}/${occasionId}`)
        .set("Authorization", `Bearer ${testUserId}`)
        .send(updatedData);

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('id', occasionId);
      expect(response.body).toHaveProperty('userId', testUserId);
      expect(response.body).toHaveProperty('name', updatedData.name);
      expect(response.body).toHaveProperty('occasionType', updatedData.occasionType);
      expect(response.body).toHaveProperty('month', updatedData.month);
      expect(response.body).toHaveProperty('day', updatedData.day);
    });

    it("should return 404 when occasion does not exist", async () => {
      const nonExistentId = "non-existent-id-123";
      const updatedData = {
        name: "Updated Name",
        occasionType: OccasionType.Birthday,
        month: Month.January,
        day: 1,
      };

      const response = await request(app)
        .put(`${path}/${nonExistentId}`)
        .set("Authorization", `Bearer ${testUserId}`)
        .send(updatedData);

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'Occasion not found');
    });

    it("should return 400 when required fields are missing", async () => {
      const invalidData = {
        name: "Updated Name",
        // Missing occasionType, month, and day
      };

      const response = await request(app)
        .put(`${path}/${occasionId}`)
        .set("Authorization", `Bearer ${testUserId}`)
        .send(invalidData);

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toContain('missing or incorrect');
    });

    it("should return 400 when day is out of valid range", async () => {
      const invalidData = {
        name: "Updated Name",
        occasionType: OccasionType.Birthday,
        month: Month.January,
        day: 0, // Invalid: day must be between 1 and 31
      };

      const response = await request(app)
        .put(`${path}/${occasionId}`)
        .set("Authorization", `Bearer ${testUserId}`)
        .send(invalidData);

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error');
    });

    it("should return 403 when userId does not own the occasion", async () => {
      const differentUserId = "different-user-id-456";
      const updatedData = {
        name: "Unauthorized Update Attempt",
        occasionType: OccasionType.Birthday,
        month: Month.January,
        day: 1,
      };

      const response = await request(app)
        .put(`${path}/${occasionId}`)
        .set("Authorization", `Bearer ${differentUserId}`)
        .send(updatedData);

      expect(response.status).toBe(403);
      expect(response.body).toHaveProperty('error');
      expect(response.body.error).toBe('Forbidden: You can only edit your own occasions');
    });
  });
});
