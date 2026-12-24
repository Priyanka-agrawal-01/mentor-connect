# MentorConnect

MentorConnect is a mentorship platform that connects students with alumni. It ranks mentors by the skills, interests and career goals they share with a student, handles mentorship requests, and lets people chat in real time. It runs on a Node.js and Express backend with MongoDB, and a static HTML and JavaScript frontend.

## Project Structure

- `client/`
  - Frontend application with HTML, CSS, and JavaScript.
  - Includes UI pages like `dashboard.html`, `search.html`, `chat.html`, `profile.html`, and `login.html`.
  - The communities, mentor exam, AI assistant and verification pages are unfinished, so the app doesn't link to them yet.
  - `js/` contains client logic for authentication, chat, community interaction, and page behavior.
  - `css/` contains styling and may use Tailwind + Sass build tooling.
  - `assets/` contains static files such as profile images.

- `server/`
  - Backend API and real-time service.
  - `server.js`: Express app setup, middleware, route mounting, MongoDB connection, and static file serving.
  - `socket.js`: Socket.IO implementation for real-time messaging and online presence.
  - `routes/`: REST API endpoints for auth, users, mentorships, messages, goals, badges, communities, and search.
  - `models/`: Mongoose schemas for Badge, Community, Conversation, Goal, Message, and User.
  - `middleware/`: authentication helpers and request validation.
  - `services/`: a document verification prototype. It isn't connected to the app, and its results are simulated.
  - `utils/`: shared utility functions like database connection helpers.

## Tech Stack

- Backend: Node.js, Express, MongoDB, Mongoose, Socket.IO
- Authentication: JSON Web Tokens (`jsonwebtoken`), `bcryptjs`
- Frontend: HTML, CSS, JavaScript, Bootstrap, Tailwind CSS, jQuery
- Dev tools: `nodemon`, `live-server`, `concurrently`, `sass`, `postcss`, Babel

## Key Features

- User accounts and profiles, with JWT authentication
- Mentor matching: each mentor gets a score out of 100, weighted 50% on shared skills, 30% on interests and 20% on career goals
- Mentorship requests that mentors can accept or decline
- Real-time chat with saved messages and online status, using Socket.IO
- Search for people by name, batch, branch and interest
- API endpoints for communities, goals and badges. The app doesn't have finished pages for these yet

## Running the Project

You need Node.js 22 and a MongoDB database, such as a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster.

1. Install the server's packages from the root folder:

   ```bash
   npm ci --prefix server
   ```

2. Create a file named `.env` in the root folder. Git ignores it, so your passwords stay on your computer.

   ```
   MONGODB_URI=your MongoDB connection string
   JWT_SECRET=a long random value
   ```

   This prints a random value you can use for `JWT_SECRET`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Start the app and open http://localhost:5000:

   ```bash
   npm start
   ```

## Deploying to Render

`render.yaml` holds the settings, so there is little to fill in.

1. In the [Render Dashboard](https://dashboard.render.com), choose **New > Blueprint** and connect this repository.
2. When Render asks for `MONGODB_URI`, paste your MongoDB connection string. Render creates `JWT_SECRET` itself.
3. Click **Deploy Blueprint**. The first deploy fails if Atlas doesn't accept connections from Render yet, which the next steps fix.
4. Open the new `mentor-connect` service, choose **Connect > Outbound**, and copy the IP ranges.
5. In MongoDB Atlas, open **Network Access** and add each range.
6. Back in Render, choose **Manual Deploy > Deploy latest commit**. The app's address is at the top of the service's page.

On Render's free plan the app goes to sleep after 15 minutes without visitors, and the next visit takes about a minute to load.

## Notes

- The Express server serves the pages in `client/` as well as the API and Socket.IO, so everything runs from one address.
- `server/routes` and `server/models` are the main places to update API behavior and database structure.
