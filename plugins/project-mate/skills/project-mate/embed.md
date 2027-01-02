# Put the board in an app or a web page

Two parts: a route on the app's server that mints a token, and a page that shows the board. The package is `ains-project-mate-embed` 1.0.0.

## 1. The server route

The key stays on the server. A token is for one page load and lives two minutes, so mint one each time and do not cache or log it. Any language works: it is one POST request.

```js
// Node 18+, any framework. AINS_API_KEY comes from your secret store.
import express from "express";
const app = express();

app.post("/tracker-token", requireLoggedInUser, async (req, res) => {
  const r = await fetch("https://projects.ai-no-te.io/tracker/v1/embed/tokens", {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.AINS_API_KEY}`,
      "content-type": "application/json",
      "ains-workspace": "default",            // the workspace this person sees; any name, made on the first write
    },
    body: JSON.stringify({
      origin: "https://app.example.com",      // your page's origin, must be on the allow-list
      actor: req.user.id,                     // who is looking; shows up as the actor on changes
      actor_kind: "person",
      read_only: !req.user.canEdit,           // true: this person can look, not change
      scopes: ["items:create", "items:status", "comments:create"], // optional capability scopes
      project_ids: ["CLIENT"],                // optional project allowlist
      ttl_seconds: 120,                       // 30 to 600
    }),
  });
  if (!r.ok) return res.status(502).json({ error: "mint_failed" });
  const { token } = await r.json();
  res.set("cache-control", "no-store").json({ token });
});
```

- `requireLoggedInUser` stands for the app's own sign-in check.
- A viewer with neither `read_only` nor `scopes` can change and delete everything. Without `project_ids` they see every project in the workspace.
- `201` means that the key and the origin are right. `403` with `plan_no_embed` means that a live key needs the App plan. `origin_not_allowed` means that the page's origin is not on the list yet.

## 2. The page

Install it with `npm install ains-project-mate-embed@1.0.0`. The embed id is `e` and 16 hex characters; it is `embed_id` in the answer when the route mints a token, and the person also sees it in the console.

```html
<div id="board" style="height: 640px"></div>
```

```js
import { init, BoardEmbed, EmbedEvent, AuthStatus } from "ains-project-mate-embed";

init({
  host: "https://projects.ai-no-te.io",
  embedId: "e0123456789abcdef",
  getAuthToken: () => fetch("/tracker-token", { method: "POST" }).then((r) => r.json()).then((j) => j.token),
}).on(AuthStatus.Failure, (why) => console.warn("board sign-in failed:", why));

const board = new BoardEmbed("#board");
board.on(EmbedEvent.Error, (e) => console.warn("board:", e.code, e.detail));
board.render();
```

React 18 or later: call `init` once outside the components, then

```jsx
import { BoardEmbed, useEmbedRef } from "ains-project-mate-embed/react";

function Work() {
  const board = useEmbedRef();
  return <BoardEmbed ref={board} style={{ height: 640 }} onItemSelect={({ id }) => board.current.trigger("navigate", { view: "item", item_id: id })} />;
}
```

Without a bundler, copy `dist/tracker-embed.min.js` from the package to the app's own server and load it with a script tag. The same names are then on `window.TrackerEmbed`.

## Good to know

- With a Content-Security-Policy, the page needs `frame-src https://projects.ai-no-te.io`.
- If the page is itself shown inside another site, that site's origin must be on the list too.
- `ListEmbed`, `MapEmbed`, `SessionsEmbed` and `ItemEmbed(el, { itemId })` show other views. The sessions view needs the scope `sessions:read`.
- Look: `customizations.style.variables`, such as `{ accent: "#0b5fff", radius: "8px", scheme: "dark" }`. Language: `locale: "en"` or `"ja"`.
- Hiding an action in the page changes the look only. What a viewer may do is set when the token is minted.
