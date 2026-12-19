# Demo script (about 7 minutes)

This walks through the main requirements with two users side by side: authentication, roles, leads, conversion, deals and stage history, tasks, the dashboard, real-time and persistent notifications, and access control.

## Before you start

1. Start the stack as in the [README](../README.md#installation-and-running-windows-powershell), with `docker compose up -d`, the backend on :4000 and the frontend on :3000. Run `npm run db:seed` so the three demo accounts exist.
2. Use two browser tabs or windows side by side. The session is stored per tab, so each can be signed in as a different user:
   - **Window A:** `admin@salesflow.demo`
   - **Window B:** `rep1@salesflow.demo`

   Their passwords are the `SEED_ADMIN_PASSWORD` and `SEED_REP1_PASSWORD` values you set in `backend/.env`.
3. Optionally open http://localhost:4000/api/docs in a third tab.

The steps below create the data live, so no fake data is needed.

## Script

| Time | Window | Do | Say / point out |
| ---- | ------ | -- | --------------- |
| 0:00 | A | Show the login page, then sign in as the admin. | JWT sign-in with a one-hour token. Wrong credentials get one generic message, and login is rate-limited. |
| 0:30 | A | Dashboard. Point at the **Organization-wide records** badge and the **Live** indicator. | Admins see organization-wide metrics. Money is an exact decimal shown in INR. "Live" means the Socket.IO connection is up. |
| 1:00 | B | Sign in as rep 1. Point at **Your records only**. | Same app, but the sales rep sees only their own records. |
| 1:15 | A | **Leads**, then **New lead**. Fill in the fields, set **Assigned sales rep** to *Demo Sales Rep 1*, and create it. Click **New lead** again and enter the same email in capital letters. | The second attempt gets the API's 409 message: emails are stored lower-cased and trimmed, and must be unique. Cancel the duplicate. |
| 2:00 | B | Without refreshing, watch the toast, the bell count and the dashboard update. | The notification row was written in the same database transaction as the assignment. The server then pushed it only to rep 1's private Socket.IO room. |
| 2:30 | B | **Leads**, open the new lead, set **Status** to *Contacted* and then *Qualified*. Click **Convert to deal**, enter a value such as `125000.50` and a closing date, then confirm. | The status dropdown offers only allowed transitions. Conversion happens once: the lead is locked and `deals.lead_id` is unique, so a second attempt gets 409. |
| 3:30 | B | **Deals**: open the deal and change **Pipeline stage** to *Proposal*. Show **Stage history**. | Each stage change writes a history row in the same transaction: old stage, new stage, who and when. |
| 4:00 | A | **Deals**, then **Pipeline**. Change the deal's stage to *Negotiation* from its card. | The board uses the same API. Rep 1 gets a real-time "Deal stage changed" notification (show it in window B). |
| 4:30 | B | On the deal, click **Add task**. Give it a due date in the past, then another task due in 2 days. Open **Tasks** and switch between **Upcoming** and **Overdue**. Mark the overdue task *Completed*. | A task is linked to exactly one lead or deal. A completed task is never shown as overdue. |
| 5:30 | B | Open the **Notifications** page, then click **Mark all as read**. Reload the page. | Notifications persist. Anything missed while offline is loaded over REST after reconnecting. |
| 6:00 | A | **Leads**: try to delete the converted lead. | Deletion is blocked with 409 because the lead has a deal. Records that carry history are never deleted. |
| 6:30 | B | Sign out, then sign in as `rep2@salesflow.demo` and search for the same lead. | Rep 2 sees nothing. Opening the record's link directly returns "Lead not found" (404), because access is enforced on the server, not only in the UI. |
| 7:00 | (any) | Optional: shrink the window to phone width and open the menu. Show Swagger at `/api/docs`. | The layout is responsive, and the API is documented (Swagger is off by default in production). |

## If something goes wrong

- **The "Live" indicator says "Reconnecting":** check that the API is running and that `FRONTEND_ORIGIN` in `backend/.env` matches the frontend URL.
- **Rate-limit error (429) on login:** the limit is 10 sign-ins per minute per IP. Wait a minute.
- **After the demo:** the records you created stay in the database. Delete them as the admin, which works for records without history. Otherwise use a fresh database.
