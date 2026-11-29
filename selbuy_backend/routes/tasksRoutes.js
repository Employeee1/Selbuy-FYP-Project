const express = require("express");
const { protect, restrictTo, requirePermission } = require("../middleware/auth");
const {
  listTasks,
  getTask,
  createTask,
  updateTask,
  deleteTask,
  getTaskActivities,
  getAssignees,
} = require("../controllers/taskController");

const router = express.Router();

router.use(protect, restrictTo("admin", "staff"), requirePermission("board", "view"));

router.get("/", listTasks);
router.post("/", requirePermission("board", "edit"), createTask);
router.get("/assignees", getAssignees);
router.get("/activities", getTaskActivities);
router.get("/:id", getTask);
router.put("/:id", requirePermission("board", "edit"), updateTask);
router.delete("/:id", requirePermission("board", "edit"), deleteTask);

module.exports = router;
