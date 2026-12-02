# Release demo checklist

The starter can demonstrate only the landing page and health connection. The final sequence below is the target after implementation.

1. Register a fictional student and log in.
2. Create a semester and manually add a course.
3. Upload a supported fictional schedule, review the preview and confirm courses.
4. Edit a course and show that the saved values persist.
5. Enter an assignment due date and different workload ratings.
6. Save availability and generate a study plan.
7. Show no class/availability conflicts and greater allocation for higher workload.
8. Show the insufficient-time message for a constrained schedule.
9. Log out; verify the old session no longer accesses protected data.
10. Log in again and show persisted academic information.
11. Demonstrate that another account cannot access the first account's records.

Before presenting: run npm run check, perform the workflow from a clean clone, confirm fictional fixtures, and record the tested commit/release tag.
